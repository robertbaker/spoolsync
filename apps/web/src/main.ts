import "./lib/theme-init";
import { mount } from "svelte";

import App from "./App.svelte";

import "./app.css";

const target = document.getElementById("app");
if (!target) throw new Error("SpoolSync app root is missing.");

mount(App, { target });
