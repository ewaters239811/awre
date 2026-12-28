import { Component, Suspense, lazy, useEffect, useState, type ErrorInfo, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { AccountSync } from "@/components/account-sync";
import { Navigation } from "@/components/navigation";
import { ThemeSync } from "@/components/theme-controls";
import { Button } from "@/components/ui/button";
import { syncLocalDataToAccount } from "@/lib/account-data";
import { mobileLinkPath } from "./platform/deep-links";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "./platform/supabase";
import { syncCheckInReminderAccount } from "./platform/reminders";

const Home = lazy(() => import("@/app/page"));
const Login = lazy(() => import("@/app/login/page"));
const Onboarding = lazy(() => import("@/app/onboarding/page"));
const CheckIn = lazy(() => import("@/app/check-in/page"));
const Today = lazy(() => import("@/app/review/page"));
const Patterns = lazy(() => import("@/app/dashboard/page"));
const Talk = lazy(() => import("@/app/guide/page"));
const Stillness = lazy(() => import("@/app/tune-in/page"));
const Settings = lazy(() => import("@/app/settings/page"));
const History = lazy(() => import("@/app/history/page"));
const Goals = lazy(() => import("@/app/manifestations/page"));
const Letters = lazy(() => import("@/app/letters/page"));
const Account = lazy(() => import("@/app/account/page"));
const About = lazy(() => import("@/app/about/page"));
const Teachings = lazy(() => import("@/app/teachings/page"));
const Results = lazy(() => import("@/app/results/page"));
const Reset = lazy(() => import("@/app/reset-password/page"));

function NativeLifecycle() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    const open = (url: string) => { const path = mobileLinkPath(url); if (active && path) navigate(path, { replace: true }); };
    const links = App.addListener("appUrlOpen", ({ url }) => open(url));
    const state = App.addListener("appStateChange", ({ isActive }) => {
      if (isSupabaseConfigured()) {
        const auth = createSupabaseBrowserClient().auth;
        if (isActive) auth.startAutoRefresh(); else auth.stopAutoRefresh();
      }
      if (isActive) {
        window.dispatchEvent(new Event("focus"));
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    const notifications = LocalNotifications.addListener("localNotificationActionPerformed", () => navigate("/check-in"));
    const refreshReminders = () => {
      if (isSupabaseConfigured()) void createSupabaseBrowserClient().auth.getSession()
        .then(({ data }) => syncCheckInReminderAccount(data.session?.user.id ?? null)).catch(() => undefined);
    };
    window.addEventListener("clearpth:check-ins-changed", refreshReminders);
    void App.getLaunchUrl().then((result) => { if (result?.url) open(result.url); });
    return () => { active = false; void links.then((listener) => listener.remove()); void state.then((listener) => listener.remove()); void notifications.then((listener) => listener.remove()); window.removeEventListener("clearpth:check-ins-changed", refreshReminders); };
  }, [navigate]);
  return null;
}

function AuthCallback() {
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const finish = async () => {
      const code = new URLSearchParams(location.search).get("code");
      if (!code) throw new Error("This account link is missing or expired. Please try again.");
      const { error } = await createSupabaseBrowserClient().auth.exchangeCodeForSession(code);
      if (error) throw error;
      const profile = await syncLocalDataToAccount();
      if (active) navigate(profile?.hasOnboardingProfile ? "/" : "/onboarding", { replace: true });
    };
    void finish().catch(() => { if (active) setError("This account link is expired or already used. Please sign in again."); });
    return () => { active = false; };
  }, [location.search, navigate]);
  return <main className="clearpth-mobile-start"><div><h1 className="text-2xl font-semibold">{error ? "Open a new link" : "Connecting your account"}</h1>{error && <><p className="mt-4 max-w-md text-muted-foreground">{error}</p><Button className="mt-6" onClick={() => navigate("/login", { replace: true })}>Sign in</Button></>}</div></main>;
}

function ResetRoute() {
  const location = useLocation();
  return <Reset key={location.search} />;
}

class AppBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(_error: Error, _info: ErrorInfo) { /* Never log private reflection or session contents. */ }
  render() {
    if (this.state.failed) return <main className="clearpth-mobile-start"><div><h1 className="text-2xl font-semibold">Let&apos;s try again.</h1><Button className="mt-6" onClick={() => window.location.assign("/")}>Return home</Button></div></main>;
    return this.props.children;
  }
}

export function MobileApp() {
  return <AppBoundary>
    <ThemeSync /><NativeLifecycle />
    <div className="aura-animated-backdrop" aria-hidden />
    <Navigation />
    <Suspense fallback={<main className="clearpth-mobile-start"><p className="text-muted-foreground">A moment...</p></main>}>
      <Routes>
        <Route path="/" element={<Home />} /><Route path="/login" element={<Login />} />
        <Route path="/onboarding" element={<Onboarding />} /><Route path="/check-in" element={<CheckIn />} />
        <Route path="/review" element={<Today />} /><Route path="/dashboard" element={<Patterns />} />
        <Route path="/guide" element={<Talk />} /><Route path="/tune-in" element={<Stillness />} />
        <Route path="/settings" element={<Settings />} /><Route path="/history" element={<History />} />
        <Route path="/manifestations" element={<Goals />} /><Route path="/letters" element={<Letters />} />
        <Route path="/account" element={<Account />} /><Route path="/about" element={<About />} />
        <Route path="/teachings" element={<Teachings />} /><Route path="/results" element={<Results />} />
        <Route path="/reset-password" element={<ResetRoute />} /><Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/ritual" element={<Navigate to="/check-in" replace />} /><Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
    <AccountSync />
  </AppBoundary>;
}
