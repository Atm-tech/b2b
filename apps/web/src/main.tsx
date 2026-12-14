import "./app/trackRequests";
import {ActionLoader} from "./components/ActionLoader";
import {initializeNativeRuntime,isNativeApp} from "./app/nativeRuntime";
import {installErrorLogReporter} from "./app/errorLogReporter";
import {API_BASE} from "./app/shared";
import {AppErrorBoundary} from "./components/AppErrorBoundary";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { FeedbackToasts } from "./components/FeedbackToasts";
import "./styles.css";
import "./bconnect-workspace.css";
import "./mobile-viewport.css";
import "./app-shell.css";
import "./app/mobileViewport";

const GuidePortal = React.lazy(() => import("./features/guides/GuidePortal"));
const isGuideRoute = /^\/guide(?:\/|$)/.test(window.location.pathname);
const StaffDesignWorkspace = import.meta.env.DEV ? React.lazy(() => import("./features/staff-design/StaffDesignWorkspace")) : null;
const isStaffDesignRoute = import.meta.env.DEV && import.meta.env.VITE_STAFF_DESIGN_PREVIEW === "true" && window.location.pathname === "/staff-design";

installErrorLogReporter(API_BASE);
void initializeNativeRuntime().catch(()=>{});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ActionLoader />
    <FeedbackToasts />
    <AppErrorBoundary>{isStaffDesignRoute && StaffDesignWorkspace ? <React.Suspense fallback={<p role="status">Loading local account design…</p>}><StaffDesignWorkspace /></React.Suspense> : isGuideRoute ? <React.Suspense fallback={<p role="status">Training load ho rahi hai…</p>}><GuidePortal /></React.Suspense> : <App />}</AppErrorBoundary>
  </React.StrictMode>
);

if (!isNativeApp()&&"serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/service-worker.js",{updateViaCache:"none"}).then(registration=>registration.update()).catch(()=>{});
  });
}
import "./uat.css";

import './features/analytics/ana-theme.css';
