import { authHandlers } from "./auth";
import { memberHandlers } from "./members";
import { crmHandlers } from "./crm";
import { crmMvpHandlers } from "./crm-mvp";
import { analyticsHandlers } from "./analytics";
import { enquiryHandlers } from "./enquiries";
import { smartLeadsHandlers } from "./smart-leads";
import { socialListeningHandlers } from "./social-listening";
import { dashboardHandlers } from "./dashboard";
import { outreachHandlers } from "./outreach";
import { emailAutomationHandlers } from "./email-automation";
import { whatsappHandlers } from "./whatsapp";

export const handlers = [
  ...authHandlers,
  ...memberHandlers,
  ...crmMvpHandlers,
  ...crmHandlers,
  ...analyticsHandlers,
  ...enquiryHandlers,
  ...smartLeadsHandlers,
  ...socialListeningHandlers,
  ...dashboardHandlers,
  ...outreachHandlers,
  ...emailAutomationHandlers,
  ...whatsappHandlers,
];

