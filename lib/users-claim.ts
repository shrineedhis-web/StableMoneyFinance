import { claimTasksByName } from "./tasks";
import { acceptInvite as accept, type AppUser } from "./users";

export const acceptInvite = accept;

/** If the person is linked to Slack, attach tasks listed under their name to their Slack account (for @mentions). */
export async function claimByName(u: AppUser) {
  if (u.slackId) await claimTasksByName(u.slackId, u.name).catch(() => {});
}
