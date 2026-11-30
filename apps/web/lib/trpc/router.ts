import { router } from "./trpc";
import { groupsRouter } from "./routers/groups";
import { threadsRouter } from "./routers/threads";
import { messagesRouter } from "./routers/messages";
import { invitesRouter } from "./routers/invites";
import { onboardingRouter } from "./routers/onboarding";
import { profileRouter } from "./routers/profile";
import { searchRouter } from "./routers/search";
import { pollsRouter } from "./routers/polls";
import { smetersRouter } from "./routers/smeters";
import { rpsRouter } from "./routers/rps";
import { notificationsRouter } from "./routers/notifications";
import { linksRouter } from "./routers/links";
import { calendarRouter } from "./routers/calendar";
import { docsRouter } from "./routers/docs";

export const appRouter = router({
  groups: groupsRouter,
  threads: threadsRouter,
  messages: messagesRouter,
  invites: invitesRouter,
  onboarding: onboardingRouter,
  profile: profileRouter,
  search: searchRouter,
  polls: pollsRouter,
  smeters: smetersRouter,
  rps: rpsRouter,
  notifications: notificationsRouter,
  links: linksRouter,
  calendar: calendarRouter,
  docs: docsRouter,
});

export type AppRouter = typeof appRouter;
