import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WikiPermissionPicker } from "../WikiPermissionPicker";
import type { WikiPageDetail } from "@/types/wiki";

const samplePage: WikiPageDetail = {
  id: "page-1",
  workspaceId: "ws-1",
  boardId: null,
  parentId: null,
  slug: "overview",
  title: "Overview",
  contentMarkdown: "# Overview",
  visibility: "WORKSPACE",
  allowedUserIds: [],
  allowedFunctionalRoles: [],
  isPinned: true,
  indexStatus: "READY",
  lastIndexedAt: null,
  chunkCount: 2,
  version: 3,
  createdBy: "u-1",
  updatedBy: "u-1",
  deletedAt: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
};

describe("WikiPermissionPicker", () => {
  it("renders read-only badge without edit controls when canEdit is false", () => {
    render(
      <WikiPermissionPicker
        page={samplePage}
        canEdit={false}
        boards={[{ id: "b-1", name: "Core Board" }]}
        members={[{ id: "u-2", name: "Bob" }]}
        onSave={vi.fn()}
      />
    );

    expect(screen.getByText("Workspace")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Edit page permissions/i })).toBeNull();
  });

  it("keeps edits across rerenders and dismisses on Escape",()=>{
    const picker=()=> <WikiPermissionPicker page={{...samplePage,allowedUserIds:[]}} canEdit boards={[]} members={[]} onSave={vi.fn()}/>;
    const {rerender}=render(picker());
    fireEvent.click(screen.getByLabelText("Edit page permissions"));
    fireEvent.click(screen.getByRole("radio",{name:/Restricted/i}));
    rerender(picker());
    expect((screen.getByRole("radio",{name:/Restricted/i}) as HTMLInputElement).checked).toBe(true);
    fireEvent.keyDown(screen.getByRole("dialog"),{key:"Escape"});
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("allows writer to switch to RESTRICTED, select role/member, and save with OCC version", async () => {
    const onSave = vi.fn().mockResolvedValueOnce(undefined);
    render(
      <WikiPermissionPicker
        page={samplePage}
        canEdit={true}
        boards={[{ id: "b-1", name: "Core Board" }]}
        members={[{ id: "u-2", name: "Bob" }]}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Edit page permissions/i }));
    fireEvent.click(screen.getByRole("radio", { name: /Restricted/i }));
    fireEvent.click(screen.getByRole("button", { name: "QA Tester" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Bob/i }));
    fireEvent.click(screen.getByRole("button", { name: /Save permissions/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        version: 3,
        visibility: "RESTRICTED",
        boardId: null,
        allowedUserIds: ["u-2"],
        allowedFunctionalRoles: ["QA_TESTER"],
      });
    });
  });
});
