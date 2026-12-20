import { z } from "zod";
import {
  BOARD_MEMBER_LIMITS,
  PROFILE_FIELD_LIMITS,
  SKILL_TAG_LIMITS,
} from "@/constants/domain-specialties";

export const skillsArraySchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, "Skill cannot be empty")
      .max(
        SKILL_TAG_LIMITS.maxLength,
        `Each skill cannot exceed ${SKILL_TAG_LIMITS.maxLength} characters`
      )
  )
  .max(
    SKILL_TAG_LIMITS.maxItems,
    `You can add at most ${SKILL_TAG_LIMITS.maxItems} skills`
  );

export const profileSchema = z.object({
  fullName: z
    .string({ required_error: "Full name is required" })
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name cannot exceed 120 characters"),
  headline: z
    .string()
    .trim()
    .max(
      PROFILE_FIELD_LIMITS.headlineMaxLength,
      `Headline cannot exceed ${PROFILE_FIELD_LIMITS.headlineMaxLength} characters`
    )
    .default(""),
  skills: skillsArraySchema.default([]),
  bio: z
    .string()
    .trim()
    .max(
      PROFILE_FIELD_LIMITS.bioMaxLength,
      `Bio cannot exceed ${PROFILE_FIELD_LIMITS.bioMaxLength} characters`
    )
    .default(""),
});

export const boardMemberProfileSchema = z.object({
  specialty: z
    .string()
    .trim()
    .max(
      BOARD_MEMBER_LIMITS.specialtyMaxLength,
      `Specialty cannot exceed ${BOARD_MEMBER_LIMITS.specialtyMaxLength} characters`
    )
    .default(""),
  skills: skillsArraySchema.default([]),
  maxActiveCards: z
    .number({ invalid_type_error: "Enter a whole number between 1 and 100" })
    .int("Max active cards must be a whole number")
    .min(
      BOARD_MEMBER_LIMITS.minActiveCards,
      `Max active cards must be at least ${BOARD_MEMBER_LIMITS.minActiveCards}`
    )
    .max(
      BOARD_MEMBER_LIMITS.maxActiveCards,
      `Max active cards cannot exceed ${BOARD_MEMBER_LIMITS.maxActiveCards}`
    ),
  githubUsername: z
    .string()
    .trim()
    .max(
      BOARD_MEMBER_LIMITS.githubUsernameMaxLength,
      `GitHub username cannot exceed ${BOARD_MEMBER_LIMITS.githubUsernameMaxLength} characters`
    )
    .default(""),
});

export const changePasswordFormSchema = z
  .object({
    oldPassword: z
      .string({ required_error: "Current password is required" })
      .min(1, "Current password is required"),
    newPassword: z
      .string({ required_error: "New password is required" })
      .min(8, "New password must be at least 8 characters")
      .max(128, "New password cannot exceed 128 characters")
      .regex(/[A-Z]/, "New password must contain at least 1 uppercase letter")
      .regex(/[0-9]/, "New password must contain at least 1 number"),
    confirmPassword: z
      .string({ required_error: "Please confirm your new password" })
      .min(1, "Please confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "New passwords do not match",
    path: ["confirmPassword"],
  })
  .refine((data) => data.oldPassword !== data.newPassword, {
    message: "New password must be different from your current password",
    path: ["newPassword"],
  });
