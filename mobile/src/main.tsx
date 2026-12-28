import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MobileApp } from "./mobile-app";
import { installMobileApiTransport } from "./platform/api";
import "./styles.css";

installMobileApiTransport();
createRoot(document.getElementById("root")!).render(<BrowserRouter><MobileApp /></BrowserRouter>);
