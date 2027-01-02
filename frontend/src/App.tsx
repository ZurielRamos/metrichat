import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import { lastAccountPath, rememberAccountFromPath } from "@/lib/lastAccount";
import { hasPlatformAccess, canPlatform, type PlatformPermission } from "@/lib/platform";
import { Toaster } from "sonner";
import { AuthProvider, TWO_FACTOR_CHALLENGE_PATH, TWO_FACTOR_SETUP_PATH, useAuth } from "./context/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { PendingInvites } from "./components/PendingInvites";
import { AppLoader } from "./components/AppLoader";
import { SIGNUP_URL } from "./services/signup";
import { AppLayout } from "./components/layout/AppLayout";
import { AdminLayout } from "./components/layout/AdminLayout";

// Páginas cargadas de forma perezosa (code-splitting por ruta).
// Cada página usa named export, por eso se mapea a { default: m.X }.
const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const Import = lazy(() => import("./pages/Import").then((m) => ({ default: m.Import })));
const Clients = lazy(() => import("./pages/Clients").then((m) => ({ default: m.Clients })));
const ClientDetail = lazy(() => import("./pages/ClientDetail").then((m) => ({ default: m.ClientDetail })));
const DeletedContacts = lazy(() => import("./pages/DeletedContacts").then((m) => ({ default: m.DeletedContacts })));
const ClientSchema = lazy(() => import("./pages/ClientSchema").then((m) => ({ default: m.ClientSchema })));
const Campaigns = lazy(() => import("./pages/Campaigns").then((m) => ({ default: m.Campaigns })));
const CampaignDetail = lazy(() => import("./pages/CampaignDetail").then((m) => ({ default: m.CampaignDetail })));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));
const Team = lazy(() => import("./pages/Team").then((m) => ({ default: m.Team })));
const Profile = lazy(() => import("./pages/Profile").then((m) => ({ default: m.Profile })));
const Integraciones = lazy(() => import("./pages/Integraciones").then((m) => ({ default: m.Integraciones })));
const Webhooks = lazy(() => import("./pages/Webhooks").then((m) => ({ default: m.Webhooks })));
const WooCommerceIntegration = lazy(() => import("./pages/WooCommerceIntegration").then((m) => ({ default: m.WooCommerceIntegration })));
const ApiReference = lazy(() => import("./pages/ApiReference").then((m) => ({ default: m.ApiReference })));
const ComunicacionesLayout = lazy(() => import("./pages/comunicaciones/ComunicacionesLayout").then((m) => ({ default: m.ComunicacionesLayout })));
const Conversaciones = lazy(() => import("./pages/comunicaciones/chat").then((m) => ({ default: m.Conversaciones })));
const Etiquetas = lazy(() => import("./pages/comunicaciones/Etiquetas").then((m) => ({ default: m.Etiquetas })));
const Campanas = lazy(() => import("./pages/comunicaciones/Campanas").then((m) => ({ default: m.Campanas })));
const CampanaEmpty = lazy(() => import("./pages/comunicaciones/CampanaEmpty").then((m) => ({ default: m.CampanaEmpty })));
const CampanaDetail = lazy(() => import("./pages/comunicaciones/CampanaDetail").then((m) => ({ default: m.CampanaDetail })));
const Canales = lazy(() => import("./pages/comunicaciones/Canales").then((m) => ({ default: m.Canales })));
const CanalEmpty = lazy(() => import("./pages/comunicaciones/CanalEmpty").then((m) => ({ default: m.CanalEmpty })));
const CanalDetail = lazy(() => import("./pages/comunicaciones/CanalDetail").then((m) => ({ default: m.CanalDetail })));
const Plantillas = lazy(() => import("./pages/comunicaciones/Plantillas").then((m) => ({ default: m.Plantillas })));
const PlantillaEmpty = lazy(() => import("./pages/comunicaciones/PlantillaEmpty").then((m) => ({ default: m.PlantillaEmpty })));
const PlantillaDetail = lazy(() => import("./pages/comunicaciones/PlantillaDetail").then((m) => ({ default: m.PlantillaDetail })));
const Flujos = lazy(() => import("./pages/comunicaciones/Flujos").then((m) => ({ default: m.Flujos })));
const FlujoEmpty = lazy(() => import("./pages/comunicaciones/FlujoEmpty").then((m) => ({ default: m.FlujoEmpty })));
const AutomatizacionesLayout = lazy(() => import("./pages/automatizaciones/AutomatizacionesLayout").then((m) => ({ default: m.AutomatizacionesLayout })));
const Automatizaciones = lazy(() => import("./pages/automatizaciones/Automatizaciones").then((m) => ({ default: m.Automatizaciones })));
const AutomationEditor = lazy(() => import("./pages/automatizaciones/AutomationEditor").then((m) => ({ default: m.AutomationEditor })));
const AutomationConnections = lazy(() => import("./pages/automatizaciones/AutomationConnections").then((m) => ({ default: m.AutomationConnections })));
const AutomationRuns = lazy(() => import("./pages/automatizaciones/AutomationRuns").then((m) => ({ default: m.AutomationRuns })));
const FlujoEditor = lazy(() => import("./pages/comunicaciones/flujos/FlujoEditor").then((m) => ({ default: m.FlujoEditor })));
const NewChannel = lazy(() => import("./pages/comunicaciones/canales/NewChannel").then((m) => ({ default: m.NewChannel })));
const NewChannelWizard = lazy(() => import("./pages/comunicaciones/canales/NewChannelWizard").then((m) => ({ default: m.NewChannelWizard })));
const Inboxes = lazy(() => import("./pages/Inboxes").then((m) => ({ default: m.Inboxes })));
const InboxSettings = lazy(() => import("./pages/InboxSettings").then((m) => ({ default: m.InboxSettings })));
const FormBuilder = lazy(() => import("./pages/FormBuilder").then((m) => ({ default: m.FormBuilder })));
const ChatWidgetBuilder = lazy(() => import("./pages/ChatWidgetBuilder").then((m) => ({ default: m.ChatWidgetBuilder })));
const EmailBuilderPage = lazy(() => import("./pages/EmailBuilderPage").then((m) => ({ default: m.EmailBuilderPage })));
const PublicForm = lazy(() => import("./pages/PublicForm").then((m) => ({ default: m.PublicForm })));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard").then((m) => ({ default: m.AdminDashboard })));
const AdminAccounts = lazy(() => import("./pages/admin/AdminAccounts").then((m) => ({ default: m.AdminAccounts })));
const AdminAccountDetail = lazy(() => import("./pages/admin/AdminAccountDetail").then((m) => ({ default: m.AdminAccountDetail })));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers").then((m) => ({ default: m.AdminUsers })));
const PersonDetail = lazy(() => import("./pages/admin/PersonDetail").then((m) => ({ default: m.PersonDetail })));
const TwoFactorChallenge = lazy(() => import("./pages/TwoFactorChallenge").then((m) => ({ default: m.TwoFactorChallenge })));
const TwoFactorSetup = lazy(() => import("./pages/TwoFactorSetup").then((m) => ({ default: m.TwoFactorSetup })));
const AdminFinance = lazy(() => import("./pages/admin/AdminFinance").then((m) => ({ default: m.AdminFinance })));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings").then((m) => ({ default: m.AdminSettings })));
const PlanPage = lazy(() => import("./pages/PlanPage").then((m) => ({ default: m.PlanPage })));
const Credits = lazy(() => import("./pages/Credits").then((m) => ({ default: m.Credits })));
const PlanCheckout = lazy(() => import("./pages/PlanCheckout").then((m) => ({ default: m.PlanCheckout })));
const PrivacyPolicy = lazy(() => import("./pages/legal/PrivacyPolicy").then((m) => ({ default: m.PrivacyPolicy })));
const TermsOfService = lazy(() => import("./pages/legal/TermsOfService").then((m) => ({ default: m.TermsOfService })));
const DataDeletion = lazy(() => import("./pages/legal/DataDeletion").then((m) => ({ default: m.DataDeletion })));
const Login = lazy(() => import("./pages/Login").then((m) => ({ default: m.Login })));
const Pending = lazy(() => import("./pages/Pending").then((m) => ({ default: m.Pending })));
const SetupPassword = lazy(() => import("./pages/SetupPassword").then((m) => ({ default: m.SetupPassword })));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword").then((m) => ({ default: m.ForgotPassword })));
const LoginContinue = lazy(() => import("./pages/signup/LoginContinue").then((m) => ({ default: m.LoginContinue })));
const Onboarding = lazy(() => import("./pages/signup/Onboarding").then((m) => ({ default: m.Onboarding })));

/** Lleva al registro del sitio web conservando los utm_* del enlace. */
function SignupRedirect() {
  const { search } = useLocation();
  useEffect(() => {
    window.location.replace(`${SIGNUP_URL}${search}`);
  }, [search]);
  return <AppLoader />;
}

/** Guarda la cuenta que se está usando para volver a ella al iniciar sesión o abrir el sitio. */
function useRememberAccount() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  useEffect(() => {
    if (user) rememberAccountFromPath(user, pathname);
  }, [user, pathname]);
}
/** Raíz del sitio: con sesión abierta lleva a la última cuenta; sin sesión, al login. */
function RootRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <AppLoader />;
  if (!user) return <Navigate to="/login" replace />;
  // Equipo de la plataforma sin verificación en dos pasos configurada: primero la configura.
  if (user.twoFactor?.setupRequired) return <Navigate to={TWO_FACTOR_SETUP_PATH} replace />;
  const first = user.tenantRoles[0]?.tenant.slug;
  // Se registró por su cuenta y falta el asistente: lo retoma donde quedó.
  if (user.needsOnboarding && !hasPlatformAccess(user) && !first) return <Navigate to="/onboarding" replace />;
  const fallback = hasPlatformAccess(user) ? "/admin" : first ? `/${first}` : "/pending";
  return <Navigate to={lastAccountPath(user, fallback)} replace />;
}
/** Redirige una dirección anterior a la actual (`:param` se reemplaza con los parámetros de la ruta). */
function LegacyRedirect({ to }: { to: string }) {
  const params = useParams();
  const { search } = useLocation();
  const path = to.replace(/:(\w+)/g, (_, k) => encodeURIComponent(params[k] ?? ""));
  return <Navigate to={`/${encodeURIComponent(params.slug ?? "")}/${path}${search}`} replace />;
}
function ProtectedAppLayout() {
  const { user } = useAuth();
  useRememberAccount();
  const slug = window.location.pathname.split('/')[1];

  if (user && slug) {
    const hasAccess = user.tenantRoles.some((tr) => tr.tenant.slug === slug);
    if (!hasAccess) {
      // Redirect to first available tenant or /pending
      if (user.tenantRoles.length > 0) {
        return <Navigate to={lastAccountPath(user, `/${user.tenantRoles[0].tenant.slug}`)} replace />;
      }
      return <Navigate to={user.needsOnboarding ? "/onboarding" : "/pending"} replace />;
    }
  }

  return (
    <ProtectedRoute>
      <AppLayout />
    </ProtectedRoute>
  );
}

/** Muestra la página del admin solo con el permiso de plataforma; si no, lleva a la primera sección disponible. */
function AdminPage({ permission, children }: { permission: PlatformPermission; children: ReactNode }) {
  const { user } = useAuth();
  if (canPlatform(user, permission)) return <>{children}</>;
  const fallback = canPlatform(user, "finance.read") ? "/admin/finance" : canPlatform(user, "tenants.read") ? "/admin/accounts" : "/login";
  return <Navigate to={fallback} replace />;
}
function ProtectedAdminLayout() {
  const { user } = useAuth();
  useRememberAccount();
  // Usuario de plataforma cuya sesión no pasó el segundo paso y no está dentro del plazo para
  // configurarlo: el servidor no le da permisos de plataforma; se le lleva a configurarlo o a volver a entrar.
  if (user?.twoFactor?.required && !user.twoFactor.verified && !user.twoFactor.graceUntil) {
    return <Navigate to={TWO_FACTOR_SETUP_PATH} replace />;
  }
  if (user && !hasPlatformAccess(user)) {
    return <Navigate to="/login" replace />;
  }
  return (
    <ProtectedRoute>
      <AdminLayout />
    </ProtectedRoute>
  );
}

/**
 * Corrige URLs con barras duplicadas (ej. "//setup-password?token=...") que
 * llegaron en correos antiguos, para que React Router las reconozca.
 */
function NormalizePath() {
  const location = useLocation();
  if (/\/{2,}/.test(location.pathname)) {
    return (
      <Navigate
        to={{
          pathname: location.pathname.replace(/\/{2,}/g, "/"),
          search: location.search,
          hash: location.hash,
        }}
        replace
      />
    );
  }
  return null;
}

function App() {
  return (
    <BrowserRouter>
      <NormalizePath />
      <Toaster position="bottom-right" richColors closeButton />
      <AuthProvider>
        <PendingInvites />
        <Suspense fallback={<AppLoader />}>
          <Routes>
            {/* Public routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/login/continue" element={<LoginContinue />} />
            <Route path={TWO_FACTOR_CHALLENGE_PATH} element={<TwoFactorChallenge />} />
            <Route path={TWO_FACTOR_SETUP_PATH} element={<ProtectedRoute><TwoFactorSetup /></ProtectedRoute>} />
            {/* El registro vive en el sitio web; los enlaces viejos a /register llevan allá. */}
            <Route path="/register/*" element={<SignupRedirect />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/pending" element={<Pending />} />
            <Route path="/setup-password" element={<SetupPassword />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/f/:formSlug" element={<PublicForm />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfService />} />
            <Route path="/data-deletion" element={<DataDeletion />} />
            <Route path="/api-reference" element={<ApiReference />} />

            {/* Redirect root to login */}
            <Route path="/" element={<RootRedirect />} />

            {/* Admin routes */}
            <Route element={<ProtectedAdminLayout />}>
              <Route path="/admin" element={<AdminPage permission="tenants.manage"><AdminDashboard /></AdminPage>} />
              <Route path="/admin/accounts" element={<AdminPage permission="tenants.read"><AdminAccounts /></AdminPage>} />
              <Route path="/admin/accounts/:tenantId" element={<AdminPage permission="tenants.read"><AdminAccountDetail /></AdminPage>} />
              <Route path="/admin/users" element={<AdminPage permission="tenants.read"><AdminUsers /></AdminPage>} />
              <Route path="/admin/users/:id" element={<AdminPage permission="tenants.read"><PersonDetail /></AdminPage>} />
              {/* Consumos ahora es una sección de Configuración; la ruta vieja lleva allí. */}
              <Route path="/admin/billing" element={<Navigate to="/admin/settings?seccion=consumos" replace />} />
              {/* Proveedores ahora es una sección de Configuración; la ruta vieja lleva allí. */}
              <Route path="/admin/providers" element={<Navigate to="/admin/settings?seccion=proveedores" replace />} />
              <Route path="/admin/finance" element={<AdminPage permission="finance.read"><AdminFinance /></AdminPage>} />
              <Route path="/admin/settings" element={<AdminPage permission="settings.manage"><AdminSettings /></AdminPage>} />
              {/* El perfil es de la persona, no de una cuenta: el equipo de la plataforma lo abre desde el panel. */}
              <Route path="/admin/profile" element={<Profile />} />
            </Route>

            {/* Email builder — fullscreen, fuera del layout */}
            <Route path="/:slug/email-builder/:inboxId/:templateId" element={<ProtectedRoute><EmailBuilderPage /></ProtectedRoute>} />

            {/* Tenant app routes */}
            <Route element={<ProtectedAppLayout />}>
              <Route path="/:slug" element={<Dashboard />} />
              <Route path="/:slug/plan" element={<PlanPage />} />
              <Route path="/:slug/plan/checkout" element={<PlanCheckout />} />
              <Route path="/:slug/creditos" element={<Credits />} />
              <Route path="/:slug/clients/import" element={<Import />} />
              <Route path="/:slug/clients" element={<Clients />} />
              <Route path="/:slug/clients/schema" element={<ClientSchema />} />
              <Route path="/:slug/clients/deleted" element={<DeletedContacts />} />
              <Route path="/:slug/clients/:id" element={<ClientDetail />} />
              <Route path="/:slug/campaigns" element={<Campaigns />} />
              <Route path="/:slug/campaigns/:id" element={<CampaignDetail />} />
              <Route path="/:slug/comunicaciones" element={<ComunicacionesLayout />}>
                <Route index element={<Navigate to="conversaciones" replace />} />
                <Route path="conversaciones" element={<Conversaciones />} />
                <Route path="conversaciones/:conversationId" element={<Conversaciones />} />
                <Route path="etiquetas" element={<Etiquetas />} />
                <Route path="campanas" element={<Campanas />}>
                  <Route index element={<CampanaEmpty />} />
                  <Route path=":campaignId" element={<CampanaDetail />} />
                </Route>
                <Route path="canales" element={<Canales />}>
                  <Route index element={<CanalEmpty />} />
                  <Route path=":inboxId" element={<CanalDetail />} />
                </Route>
                <Route path="plantillas" element={<Plantillas />}>
                  <Route index element={<PlantillaEmpty />} />
                  <Route path=":templateId" element={<PlantillaDetail />} />
                </Route>
                <Route path="flujos" element={<Flujos />}>
                  <Route index element={<FlujoEmpty />} />
                  <Route path=":flowId" element={<FlujoEditor />} />
                </Route>
              </Route>
              <Route path="/:slug/automatizaciones" element={<AutomatizacionesLayout />}>
                <Route index element={<Automatizaciones />} />
                <Route path="conexiones" element={<AutomationConnections />} />
                <Route path="ejecuciones" element={<AutomationRuns />} />
                <Route path=":automationId" element={<AutomationEditor />} />
              </Route>
              <Route path="/:slug/comunicaciones/canales/nuevo" element={<NewChannel />} />
              <Route path="/:slug/comunicaciones/canales/nuevo/:channel" element={<NewChannelWizard />} />
              <Route path="/:slug/comunicaciones/canales/administrar" element={<Inboxes />} />
              <Route path="/:slug/comunicaciones/canales/:id/ajustes" element={<InboxSettings />} />
              {/* Direcciones anteriores (cuando se llamaban bandejas): se conservan los enlaces guardados. */}
              <Route path="/:slug/inboxes" element={<LegacyRedirect to="comunicaciones/canales/administrar" />} />
              <Route path="/:slug/inboxes/new" element={<LegacyRedirect to="comunicaciones/canales/nuevo" />} />
              <Route path="/:slug/inboxes/:id/settings" element={<LegacyRedirect to="comunicaciones/canales/:id/ajustes" />} />
              <Route path="/:slug/forms/:id" element={<FormBuilder />} />
              <Route path="/:slug/chat-widget/:inboxId" element={<ChatWidgetBuilder />} />
              <Route path="/:slug/settings" element={<Settings />} />
              <Route path="/:slug/team" element={<Team />} />
              <Route path="/:slug/profile" element={<Profile />} />
              <Route path="/:slug/integraciones" element={<Integraciones />} />
              <Route path="/:slug/integraciones/webhooks" element={<Webhooks />} />
              <Route path="/:slug/integraciones/woocommerce" element={<WooCommerceIntegration />} />
            </Route>
            {/* URL desconocida: evita la pantalla en blanco */}
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
