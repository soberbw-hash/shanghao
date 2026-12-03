import type { MemberAvailability, RoomMember } from "@private-voice/shared";

export {
  decodeMemberAvailability,
  encodeMemberAvailability,
  type MemberAvailability,
} from "@private-voice/shared";
export const availabilityLabels: Record<MemberAvailability, string> = {
  away: "暂时离开",
  eating: "吃饭中",
  restroom: "去厕所",
};
/** Phone mode masks the stored away state; ending it restores that state without another write. */
export const memberAvailabilityPresentation = (
  member: Pick<RoomMember, "callModeActive" | "availabilityStatus" | "sceneZone" | "activity">,
): { status: MemberAvailability | "phone"; label: string } | undefined => {
  if (member.callModeActive) return { status: "phone", label: "通话中" };
  const status =
    member.availabilityStatus ??
    (member.sceneZone === "restroomZone" || member.activity === "restroom" ? "away" : undefined);
  if (!status) return;
  return { status, label: availabilityLabels[status] };
};
