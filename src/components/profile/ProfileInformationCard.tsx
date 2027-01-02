import * as React from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Info, AlertCircle, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SkillTagsInput } from "@/components/common/SkillTagsInput";
import { AvatarSection } from "./AvatarSection";
import { profileSchema } from "@/schemas";
import { profileApi } from "@/apis/profile.api";
import { ApiError } from "@/apis/client";
import {
  DOMAIN_SPECIALTY_PRESETS,
  PROFILE_FIELD_LIMITS,
  normalizeSkills,
} from "@/constants/domain-specialties";
import { useAuthStore } from "@/stores/auth.store";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type {
  ProfileInformationCardProps,
  ProfileFormData,
} from "@/types";

function areSkillsEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, idx) => item === b[idx]);
}

export const ProfileInformationCard: React.FC<ProfileInformationCardProps> = ({
  user,
  onUpdateSuccess,
}) => {
  const setUser = useAuthStore((state) => state.setUser);

  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(
    user?.avatarUrl ?? null
  );
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const initialSkills = React.useMemo(
    () => (Array.isArray(user?.skills) ? user.skills : []),
    [user?.skills]
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isDirty },
  } = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: user?.fullName || "",
      headline: user?.headline ?? "",
      skills: initialSkills,
      bio: user?.bio ?? "",
    },
  });

  // Sync form when user profile changes
  React.useEffect(() => {
    if (user) {
      reset({
        fullName: user.fullName,
        headline: user.headline ?? "",
        skills: Array.isArray(user.skills) ? user.skills : [],
        bio: user.bio ?? "",
      });
      setAvatarUrl(user.avatarUrl ?? null);
    }
  }, [user, reset]);

  const currentSkills = watch("skills") ?? [];
  const currentBio = watch("bio") ?? "";
  const currentHeadline = watch("headline") ?? "";
  const hasAvatarChanged = avatarUrl !== (user?.avatarUrl ?? null);
  const hasSkillsChanged = !areSkillsEqual(currentSkills, initialSkills);
  const canSave = isDirty || hasAvatarChanged || hasSkillsChanged;

  const handleCancel = () => {
    reset({
      fullName: user?.fullName || "",
      headline: user?.headline ?? "",
      skills: initialSkills,
      bio: user?.bio ?? "",
    });
    setAvatarUrl(user?.avatarUrl ?? null);
    setSuccessMessage(null);
    setErrorMessage(null);
  };

  const onSubmit = async (data: ProfileFormData) => {
    setSuccessMessage(null);
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const updatedUser = await profileApi.updateProfile({
        fullName: data.fullName.trim(),
        avatarUrl: avatarUrl || null,
        headline: data.headline.trim() || null,
        skills: normalizeSkills(data.skills),
        bio: data.bio.trim() || null,
      });

      const latestUser = useAuthStore.getState().user;
      const mergedUser = {
        ...updatedUser,
        oauthAccounts: updatedUser.oauthAccounts ?? latestUser?.oauthAccounts,
      };
      setUser(mergedUser);
      onUpdateSuccess?.(mergedUser);
      setSuccessMessage("Profile information updated successfully.");
      reset({
        fullName: updatedUser.fullName,
        headline: updatedUser.headline ?? "",
        skills: Array.isArray(updatedUser.skills) ? updatedUser.skills : [],
        bio: updatedUser.bio ?? "",
      });
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 501 || err.status === 404 || err.code === "NOT_IMPLEMENTED") {
          setErrorMessage(
            "Profile update (PATCH /api/v1/auth/me) is currently not supported by the backend server."
          );
        } else {
          setErrorMessage(
            getUserFacingApiError(err, "Failed to update profile information.")
          );
        }
      } else {
        setErrorMessage(
          getUserFacingApiError(err, "An unexpected error occurred. Please try again.")
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 sm:p-8 shadow-xs">
      {/* Card Header */}
      <div className="border-b border-neutral-100 pb-5">
        <h2 className="text-base font-semibold text-neutral-900">
          Profile information
        </h2>
        <p className="mt-0.5 text-xs text-neutral-500">
          Manage your global profile across Workspaces. Individual Boards may override your skills and capacity for project assignments.
        </p>
      </div>

      {/* Notifications */}
      {successMessage && (
        <div className="mt-5 flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 border border-emerald-200/80 animate-in fade-in duration-200">
          <Check className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="mt-5 flex items-center gap-2 rounded-xl bg-error-50 px-3.5 py-2.5 text-xs font-medium text-error-800 border border-error-200/80 animate-in fade-in duration-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-error-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-6">
        {/* Avatar Section */}
        <AvatarSection
          currentAvatarUrl={avatarUrl}
          onAvatarChange={(newUrl) => {
            setAvatarUrl(newUrl);
            setSuccessMessage(null);
            setErrorMessage(null);
          }}
          disabled={isSubmitting}
        />

        {/* Full Name Field */}
        <div className="space-y-1.5 max-w-lg">
          <Input
            id="full-name"
            label="Full name"
            isRequired
            type="text"
            placeholder="e.g. Alex Nguyen"
            error={errors.fullName?.message}
            disabled={isSubmitting}
            {...register("fullName")}
          />
        </div>

        {/* Email Address Field (Read-only / Verified) */}
        <div className="space-y-1.5 max-w-lg">
          <div className="flex items-center justify-between">
            <label
              htmlFor="email-address"
              className="block text-xs font-medium text-neutral-700 select-none"
            >
              Email address
            </label>
            <Badge
              variant="primary"
              size="sm"
              className="gap-1 bg-primary-50 text-primary-700 border-primary-200/80 font-medium text-[11px]"
            >
              <CheckCircle2 className="h-3 w-3 text-primary-600" />
              <span>Verified</span>
            </Badge>
          </div>

          <input
            id="email-address"
            type="email"
            value={user?.email || ""}
            disabled
            readOnly
            className="w-full rounded-md border border-neutral-200 bg-neutral-100/70 px-3.5 py-2.5 text-sm text-neutral-600 cursor-not-allowed select-all"
          />

          <div className="flex items-start gap-1.5 pt-1 text-xs text-neutral-500">
            <Info className="h-3.5 w-3.5 shrink-0 text-neutral-400 mt-0.5" />
            <span>
              Email address cannot be changed directly. Contact your workspace administrator to update your email.
            </span>
          </div>
        </div>

        {/* Headline Field */}
        <div className="space-y-1.5 max-w-lg">
          <div className="flex items-center justify-between">
            <label
              htmlFor="profile-headline"
              className="block text-xs font-medium text-neutral-700 select-none"
            >
              Headline
            </label>
            <span className="text-[11px] text-neutral-400 tabular-nums">
              {currentHeadline.length}/{PROFILE_FIELD_LIMITS.headlineMaxLength}
            </span>
          </div>
          <input
            id="profile-headline"
            type="text"
            maxLength={PROFILE_FIELD_LIMITS.headlineMaxLength}
            placeholder="e.g. Frontend Engineer · React & Design Systems"
            disabled={isSubmitting}
            {...register("headline")}
            className="h-10 w-full rounded-md border border-neutral-200 bg-white px-3.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100/70"
          />
          {errors.headline?.message && (
            <p role="alert" className="text-xs text-error-600">
              {errors.headline.message}
            </p>
          )}
        </div>

        {/* Skills Field */}
        <div className="max-w-lg">
          <Controller
            name="skills"
            control={control}
            render={({ field }) => (
              <SkillTagsInput
                id="profile-skills"
                label="Skills"
                value={field.value ?? []}
                onChange={field.onChange}
                suggestions={DOMAIN_SPECIALTY_PRESETS.SOFTWARE.skills}
                helperText="Default skills used across Boards when a Board membership does not specify its own."
                disabled={isSubmitting}
                error={errors.skills?.message}
              />
            )}
          />
        </div>

        {/* Bio Field */}
        <div className="space-y-1.5 max-w-lg">
          <div className="flex items-center justify-between">
            <label
              htmlFor="profile-bio"
              className="block text-xs font-medium text-neutral-700 select-none"
            >
              Bio
            </label>
            <span className="text-[11px] text-neutral-400 tabular-nums">
              {currentBio.length}/{PROFILE_FIELD_LIMITS.bioMaxLength}
            </span>
          </div>
          <textarea
            id="profile-bio"
            rows={3}
            maxLength={PROFILE_FIELD_LIMITS.bioMaxLength}
            placeholder="Briefly describe your domain focus and strengths..."
            disabled={isSubmitting}
            {...register("bio")}
            className="w-full rounded-md border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100/70"
          />
          {errors.bio?.message && (
            <p role="alert" className="text-xs text-error-600">
              {errors.bio.message}
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-100">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCancel}
            disabled={isSubmitting || !canSave}
            className="h-9 px-4 text-xs font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 rounded-lg"
          >
            Cancel
          </Button>

          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={isSubmitting || !canSave}
            className="h-9 px-4 text-xs font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-lg shadow-xs"
          >
            {isSubmitting ? "Saving changes..." : "Save changes"}
          </Button>
        </div>
      </form>
    </div>
  );
};
