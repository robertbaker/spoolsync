import "./features/settings/theme-init";
import { mount } from "svelte";

import App from "./App.svelte";
import { startLanguage } from "./i18n";

import "./app.css";

const target = document.getElementById("app");
if (!target) throw new Error("SpoolSync app root is missing.");

startLanguage();
mount(App, { target });
