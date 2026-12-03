import type { RoomMember } from "./types/room.types";

export type MemberAvailability = NonNullable<RoomMember["availabilityStatus"]>;
const prefix = "shanghao-status:v1:";

export const encodeMemberAvailability = (status?: MemberAvailability): string =>
  `${prefix}${status ?? "available"}`;

export function decodeMemberAvailability(
  target: string,
): MemberAvailability | "available" | undefined {
  if (!target.startsWith(prefix)) return undefined;
  const value = target.slice(prefix.length);
  if (value === "available" || value === "away" || value === "eating" || value === "restroom") {
    return value;
  }
}
