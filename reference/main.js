import {experience} from "@bluejay/experience.js";
import { surveyPlugins } from "./marketplace.js";
import "./variant.css";
import { mountSite } from "@bluejay/site";
import FieldGuide from "./FieldGuide.vue";
import DemoSetup from "./DemoSetup.vue";
import Funnel from "./Funnel.vue";
import { experiment } from "./onboarding.js";
import content from "./Survey.vue";
import config from "./viewer.json";

mountSite({
  ...config, content, tool:"list_sightings",
  apps:[
    {page:"home",path:"/",title:"Overview"},
    {page:"guide",path:"/apps/field-guide/",title:"Field Guide",icon:"/apps/field-guide/icon.svg",component:FieldGuide},
    {page:"sightings",path:"/apps/sightings/",title:"Bird Sightings",icon:"/apps/sightings/icon.svg"},
  ],
  plugins:surveyPlugins(config.mcp?.resource ?? "http://127.0.0.1:17430"),
  profileSections:[
    {id:"demo-setup",label:"Demo setup",component:DemoSetup},
    {id:"landing-results",label:"Landing results",component:Funnel,developerOnly:true},
  ],
  async afterRegister() {
    const result = await experiment.track("signup");
    if (experiment.preview || result?.stage === "signup") return "#demo-setup";
  },
  demoProviders:["Google","Microsoft","GitHub","Apple"],
  demos:[
    {role:"Reader", email:"sam@example.test", password:"demo-only"},
    {role:"Member", email:"lee@example.test", password:"demo-only"},
    {role:"Developer", email:"ada@example.test", password:"demo-only"},
  ],
});

const metrics = experience("fieldnotes-web");
if (import.meta.hot) import.meta.hot.dispose(()=>metrics.stop());
