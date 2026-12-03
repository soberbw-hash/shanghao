const greetingPrefix = "shanghao-greet:v1:";
export const greetingTarget = (peerId: string) => `${greetingPrefix}${peerId}`;
export const readGreetingTarget = (target: string) =>
  target.startsWith(greetingPrefix) ? target.slice(greetingPrefix.length) : undefined;
const tossPrefix = "shanghao-toss:v1:";
export const tossTarget = (peerId: string) => `${tossPrefix}${peerId}`;
export const readTossTarget = (target: string) =>
  target.startsWith(tossPrefix) ? target.slice(tossPrefix.length) : undefined;
export const ROOM_BALL_IMPACT_MS = 510;
export const KNOCK_COOLDOWN_MS = 10_000;
