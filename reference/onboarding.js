import { landingExperiment, request } from "@bluejay/site";
export const experiment = landingExperiment("oregon-v1", event=>request("demo-funnel","POST",event));
