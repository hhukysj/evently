import { useEffect, useState, type FormEvent } from "react";
import {
  currentUser as fetchCurrentUser,
  developmentInbox,
  postAuth,
  type CurrentUser,
  type DevelopmentEmailMessage,
} from "./auth-api.js";
import {
  AdminProviderApplicationsScreen,
  ProfessionalProfileScreen,
  ProviderApplicationScreen,
} from "./ProviderScreens.js";
import { ServiceListingsScreen } from "./ServiceListingsScreen.js";
import { AdminServiceListingsScreen } from "./AdminServiceListingsScreen.js";
import { ServiceDiscoveryScreen } from "./ServiceDiscoveryScreen.js";
import { ServiceDetailScreen } from "./ServiceDetailScreen.js";
import {
  AdminTrustScreen,
  CommunityGuidelinesScreen,
  ContactSupportScreen,
  PrivacyScreen,
  TermsScreen,
} from "./TrustScreens.js";
import {
  CustomerBookingRequestsScreen,
  ProfessionalBookingRequestsScreen,
} from "./BookingScreens.js";
import {
  HallFinderScreen,
  PlanningHubScreen,
  VenueCompareScreen,
  VenueDetailScreen,
  VenueDiscoveryScreen,
  VenueFeatureDeferredScreen,
} from "./VenueScreens.js";
import {
  CostEstimatorScreen,
  GroupTravelScreen,
} from "./VenuePlanningScreens.js";
import { EventBriefsScreen } from "./EventBriefsScreen.js";
import { AdminEventBriefsScreen } from "./AdminEventBriefsScreen.js";
import {
  PublicSupplierProfileScreen,
  SupplierDirectoryScreen,
  SupplierPortalScreen,
} from "./SupplierScreens.js";
import { AdminVenueGovernanceScreen } from "./AdminVenueGovernanceScreen.js";

type AuthPage =
  | "home"
  | "register"
  | "login"
  | "verify-email"
  | "forgot-password"
  | "reset-password"
  | "provider-application"
  | "admin-provider-applications"
  | "professional-profile"
  | "professional-services"
  | "admin-service-listings"
  | "service-discovery"
  | "service-detail"
  | "customer-booking-requests"
  | "professional-booking-requests"
  | "admin-trust"
  | "admin-venue-governance"
  | "admin-event-briefs"
  | "terms"
  | "privacy"
  | "community-guidelines"
  | "contact-support";

type VenuePage =
  | "planning-hub"
  | "venue-discovery"
  | "venue-detail"
  | "hall-finder"
  | "venue-compare"
  | "cost-estimator"
  | "group-travel"
  | "event-briefs"
  | "venue-feature-deferred";

type SupplierPage = "supplier-hub" | "supplier-directory" | "supplier-profile";

type AppPage = AuthPage | VenuePage | SupplierPage;

type AuthFlowPage = Extract<
  AuthPage,
  "register" | "login" | "verify-email" | "forgot-password" | "reset-password"
>;

function currentPage(): AppPage {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/venues/compare" || path === "/compare") return "venue-compare";
  if (path === "/plan") return "planning-hub";
  if (path === "/venues") return "venue-discovery";
  if (path.startsWith("/venues/")) return "venue-detail";
  if (path === "/halls") return "hall-finder";
  if (path === "/tools/cost-estimator") return "cost-estimator";
  if (path === "/tools/travel") return "group-travel";
  if (path === "/event-briefs") return "event-briefs";
  if (path === "/supplier") return "supplier-hub";
  if (path === "/suppliers") return "supplier-directory";
  if (path.startsWith("/suppliers/")) return "supplier-profile";
  if (path === "/services") {
    return "service-discovery";
  }
  if (path.startsWith("/services/")) {
    return "service-detail";
  }
  switch (path) {
    case "/register":
      return "register";
    case "/login":
      return "login";
    case "/verify-email":
      return "verify-email";
    case "/forgot-password":
      return "forgot-password";
    case "/reset-password":
      return "reset-password";
    case "/provider/apply":
      return "provider-application";
    case "/admin/provider-applications":
      return "admin-provider-applications";
    case "/professional/profile":
      return "professional-profile";
    case "/professional/services":
      return "professional-services";
    case "/admin/service-listings":
      return "admin-service-listings";
    case "/booking-requests":
      return "customer-booking-requests";
    case "/professional/booking-requests":
      return "professional-booking-requests";
    case "/admin/trust":
      return "admin-trust";
    case "/admin/venues":
      return "admin-venue-governance";
    case "/admin/event-briefs":
      return "admin-event-briefs";
    case "/terms":
      return "terms";
    case "/privacy":
      return "privacy";
    case "/community-guidelines":
      return "community-guidelines";
    case "/contact":
      return "contact-support";
    default:
      return "home";
  }
}

function currentVenueId(): string {
  const path = window.location.pathname.replace(/\/+$/, "");
  const encodedId = path.slice("/venues/".length);
  try {
    return decodeURIComponent(encodedId);
  } catch {
    return encodedId;
  }
}

function safePostLoginPath(value: string | null): string | undefined {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return undefined;
  }
  try {
    const target = new URL(value, window.location.origin);
    if (target.origin !== window.location.origin) return undefined;
    const isServiceReturn =
      /^\/services\/[^/]+$/.test(target.pathname) &&
      target.searchParams.get("requestBooking") === "1";
    const isCustomerRequests = target.pathname === "/booking-requests";
    const isEventBriefs = target.pathname === "/event-briefs";
    const isSupplierHub = target.pathname === "/supplier";
    const isProfessionalRequests =
      target.pathname === "/professional/booking-requests";
    if (
      !isServiceReturn &&
      !isCustomerRequests &&
      !isProfessionalRequests &&
      !isEventBriefs &&
      !isSupplierHub
    ) {
      return undefined;
    }
    return `${target.pathname}${target.search}`;
  } catch {
    return undefined;
  }
}

function currentServiceListingId(): string {
  const path = window.location.pathname.replace(/\/+$/, "");
  const encodedId = path.slice("/services/".length);
  try {
    return decodeURIComponent(encodedId);
  } catch {
    return encodedId;
  }
}

function currentSupplierSlug(): string {
  const path = window.location.pathname.replace(/\/+$/, "");
  const encodedSlug = path.slice("/suppliers/".length);
  try {
    return decodeURIComponent(encodedSlug);
  } catch {
    return encodedSlug;
  }
}

function tokenFromUrl(): string {
  return new URLSearchParams(window.location.search).get("token") ?? "";
}

export default function App() {
  const page = currentPage();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [userLoading, setUserLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [inboxRevision, setInboxRevision] = useState(0);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [authScreenRevision, setAuthScreenRevision] = useState(0);

  useEffect(() => {
    const venuePages: readonly string[] = [
      "planning-hub",
      "venue-discovery",
      "venue-detail",
      "hall-finder",
      "venue-compare",
      "event-briefs",
      "venue-feature-deferred",
      "supplier-hub",
    ];
    if (!venuePages.includes(page)) return;
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const created = robots === null;
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.append(robots);
    }
    const previous = robots.content;
    robots.content = "noindex, nofollow";
    return () => {
      if (created) robots?.remove();
      else if (robots) robots.content = previous;
    };
  }, [page]);

  useEffect(() => {
    let active = true;
    void fetchCurrentUser()
      .then((current) => {
        if (active) {
          setUser(current);
        }
      })
      .catch(() => {
        if (active) {
          setSessionError("Unable to check your sign-in status.");
        }
      })
      .finally(() => {
        if (active) {
          setUserLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function logout() {
    setLogoutLoading(true);
    setSessionError("");
    try {
      await postAuth("/api/v1/auth/logout", {});
      setUser(null);
      setAuthScreenRevision((revision) => revision + 1);
    } catch (error) {
      setSessionError(errorMessage(error));
    } finally {
      setLogoutLoading(false);
    }
  }

  return (
    <main className="page">
      <header className="site-header">
        <a className="wordmark" href="/" aria-label="Evently home">
          Evently
        </a>
        <nav aria-label="Account navigation">
          <a
            href="/plan"
            aria-current={
              page === "planning-hub" ||
              page === "venue-discovery" ||
              page === "venue-detail" ||
              page === "hall-finder" ||
              page === "venue-compare"
                ? "page"
                : undefined
            }
          >
            Find venues
          </a>
          <a
            href="/services"
            aria-current={
              page === "service-discovery" || page === "service-detail"
                ? "page"
                : undefined
            }
          >
            Discover services
          </a>
          <a
            href="/suppliers"
            aria-current={
              page === "supplier-directory" || page === "supplier-profile"
                ? "page"
                : undefined
            }
          >
            Suppliers
          </a>
          {user ? (
            <>
              <span className="signed-in">{user.email}</span>
              {user.role === "customer" && (
                <>
                  <a href="/booking-requests">My booking requests</a>
                  <a href="/event-briefs">My event briefs</a>
                  <a href="/provider/apply">Apply as a provider</a>
                </>
              )}
              {user.role === "professional" && (
                <>
                  <a href="/professional/profile">Professional profile</a>
                  <a href="/professional/services">Manage services</a>
                  <a href="/professional/booking-requests">Incoming requests</a>
                  <a href="/supplier">Supplier workspace</a>
                </>
              )}
              {user.role === "admin" && (
                <>
                  <a href="/admin/provider-applications">Review applications</a>
                  <a href="/admin/service-listings">Review service listings</a>
                  <a href="/admin/trust">Reports and reviews</a>
                  <a href="/admin/venues">Venue governance</a>
                  <a href="/admin/event-briefs">Event brief register</a>
                </>
              )}
              <button
                className="button button-secondary button-small"
                disabled={logoutLoading}
                onClick={() => void logout()}
                type="button"
              >
                {logoutLoading ? "Signing out…" : "Sign out"}
              </button>
            </>
          ) : (
            <>
              <a href="/login">Sign in</a>
              <a className="nav-cta" href="/register">
                Create account
              </a>
            </>
          )}
        </nav>
      </header>

      <section
        className={
          page === "service-discovery" ||
          page === "service-detail" ||
          page === "planning-hub" ||
          page === "venue-discovery" ||
          page === "venue-detail" ||
          page === "hall-finder" ||
          page === "venue-compare" ||
          page === "event-briefs" ||
          page === "venue-feature-deferred" ||
          page === "supplier-hub" ||
          page === "supplier-directory" ||
          page === "supplier-profile"
            ? "public-page-layout"
            : "auth-layout"
        }
        aria-labelledby="page-title"
      >
        {page === "service-discovery" ||
        page === "service-detail" ||
        page === "planning-hub" ||
        page === "venue-discovery" ||
        page === "venue-detail" ||
        page === "hall-finder" ||
        page === "venue-compare" ||
        page === "event-briefs" ||
        page === "venue-feature-deferred" ||
        page === "supplier-hub" ||
        page === "supplier-directory" ||
        page === "supplier-profile" ? (
          <div className="public-page-content">
            <p className="eyebrow">Evently services</p>
            <h1 id="page-title">
              {page === "service-discovery"
                ? "Discover services"
                : page === "planning-hub"
                  ? "Plan an event"
                  : page === "venue-discovery"
                    ? "Find venues"
                    : page === "venue-detail"
                      ? "Venue details"
                      : page === "hall-finder"
                        ? "Find halls"
                        : page === "venue-compare"
                          ? "Compare venues"
                          : page === "event-briefs"
                            ? "Your event briefs"
                            : page === "supplier-hub"
                              ? "Supplier workspace"
                              : page === "supplier-directory"
                                ? "Discover suppliers"
                                : page === "supplier-profile"
                                  ? "Supplier profile"
                                  : "Planning tools"}
            </h1>
            <p className="public-page-intro">
              {page === "service-discovery" || page === "service-detail"
                ? "Browse published event services and compare their real descriptions and prices."
                : page === "event-briefs"
                  ? "Create, save and manage your event requirements and shortlisted venues."
                  : page === "supplier-hub"
                    ? "Manage venue claims, event brief responses, listings, gallery and public offers."
                    : "Browse venue and hall information from the current catalog. Specifications and indicative rates require confirmation."}
            </p>
          </div>
        ) : (
          <div className="auth-intro">
            <p className="eyebrow">Event services marketplace</p>
            <h1 id="page-title">
              {page === "home"
                ? "Plan something worth remembering."
                : page === "admin-event-briefs"
                  ? "Event brief register"
                  : page === "customer-booking-requests"
                    ? "My booking requests"
                    : page === "professional-booking-requests"
                      ? "Incoming booking requests"
                      : "Evently"}
            </h1>
            <p className="intro">
              A thoughtful place to plan events and connect with the people who
              bring them together.
            </p>
            {page === "home" && user && (
              <p className="status" role="status">
                Signed in as {user.email}
              </p>
            )}
            {page === "home" && (
              <div className="home-actions">
                <a className="button" href="/plan">
                  Plan with venues
                </a>
                <a className="button" href="/services">
                  Discover services
                </a>
                {!userLoading && !user && (
                  <>
                    <a className="text-link" href="/register">
                      Create your account
                    </a>
                    <a className="text-link" href="/login">
                      Sign in
                    </a>
                  </>
                )}
              </div>
            )}
            {userLoading && (
              <p className="muted" role="status">
                Checking your session…
              </p>
            )}
            {sessionError && (
              <p className="form-error" role="alert">
                {sessionError}
              </p>
            )}
          </div>
        )}

        {page === "provider-application" && (
          <ProviderApplicationScreen user={user} />
        )}
        {page === "admin-provider-applications" && (
          <AdminProviderApplicationsScreen user={user} />
        )}
        {page === "professional-profile" && (
          <ProfessionalProfileScreen user={user} />
        )}
        {page === "professional-services" && (
          <ServiceListingsScreen user={user} />
        )}
        {page === "admin-service-listings" && (
          <AdminServiceListingsScreen user={user} />
        )}
        {page === "service-discovery" && <ServiceDiscoveryScreen />}
        {page === "service-detail" && (
          <ServiceDetailScreen
            listingId={currentServiceListingId()}
            user={user}
            userLoading={userLoading}
          />
        )}
        {page === "planning-hub" && <PlanningHubScreen />}
        {page === "venue-discovery" && <VenueDiscoveryScreen />}
        {page === "venue-detail" && (
          <VenueDetailScreen venueId={currentVenueId()} />
        )}
        {page === "hall-finder" && <HallFinderScreen />}
        {page === "venue-compare" && <VenueCompareScreen />}
        {page === "cost-estimator" && <CostEstimatorScreen />}
        {page === "group-travel" && <GroupTravelScreen />}
        {page === "event-briefs" && (
          <EventBriefsScreen user={user} userLoading={userLoading} />
        )}
        {page === "supplier-hub" && <SupplierPortalScreen user={user} />}
        {page === "supplier-directory" && <SupplierDirectoryScreen />}
        {page === "supplier-profile" && (
          <PublicSupplierProfileScreen slug={currentSupplierSlug()} />
        )}
        {page === "venue-feature-deferred" && <VenueFeatureDeferredScreen />}
        {page === "customer-booking-requests" && (
          <CustomerBookingRequestsScreen
            user={user}
            userLoading={userLoading}
          />
        )}
        {page === "professional-booking-requests" && (
          <ProfessionalBookingRequestsScreen
            user={user}
            userLoading={userLoading}
          />
        )}
        {page === "admin-trust" && <AdminTrustScreen user={user} />}
        {page === "admin-venue-governance" && (
          <AdminVenueGovernanceScreen user={user} />
        )}
        {page === "admin-event-briefs" && (
          <AdminEventBriefsScreen user={user} />
        )}
        {page === "terms" && <TermsScreen />}
        {page === "privacy" && <PrivacyScreen />}
        {page === "community-guidelines" && <CommunityGuidelinesScreen />}
        {page === "contact-support" && <ContactSupportScreen user={user} />}
        {page !== "home" &&
          page !== "provider-application" &&
          page !== "admin-provider-applications" &&
          page !== "professional-profile" &&
          page !== "professional-services" &&
          page !== "admin-service-listings" &&
          page !== "service-discovery" &&
          page !== "service-detail" &&
          page !== "customer-booking-requests" &&
          page !== "professional-booking-requests" &&
          page !== "admin-trust" &&
          page !== "admin-venue-governance" &&
          page !== "admin-event-briefs" &&
          page !== "terms" &&
          page !== "privacy" &&
          page !== "community-guidelines" &&
          page !== "contact-support" &&
          page !== "planning-hub" &&
          page !== "venue-discovery" &&
          page !== "venue-detail" &&
          page !== "hall-finder" &&
          page !== "venue-compare" &&
          page !== "cost-estimator" &&
          page !== "group-travel" &&
          page !== "event-briefs" &&
          page !== "venue-feature-deferred" &&
          page !== "supplier-hub" &&
          page !== "supplier-directory" &&
          page !== "supplier-profile" && (
            <AuthScreen
              key={`${page}-${authScreenRevision}`}
              onAuthenticated={setUser}
              onEmailAction={() => setInboxRevision((revision) => revision + 1)}
              page={page}
              token={tokenFromUrl()}
            />
          )}
      </section>

      <footer className="site-footer">
        <nav aria-label="Trust and support">
          <a href="/terms">Terms of Service</a>
          <a href="/privacy">Privacy Policy</a>
          <a href="/community-guidelines">Community Guidelines</a>
          <a href="/contact">Contact and Support</a>
        </nav>
      </footer>

      {import.meta.env.DEV && <DevelopmentInbox revision={inboxRevision} />}
    </main>
  );
}

function AuthScreen({
  page,
  token,
  onAuthenticated,
  onEmailAction,
}: {
  page: AuthFlowPage;
  token: string;
  onAuthenticated: (user: CurrentUser) => void;
  onEmailAction: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: (form: FormData) => Promise<void>,
  ) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");
    try {
      await action(new FormData(event.currentTarget));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  if (page === "register") {
    return (
      <div className="auth-card">
        <h2>Create your account</h2>
        <p className="muted">Start with your email and a secure password.</p>
        <form
          aria-busy={loading}
          onSubmit={(event) =>
            void submit(event, async (form) => {
              const result = await postAuth<{ message: string }>(
                "/api/v1/auth/register",
                {
                  email: value(form, "email"),
                  password: value(form, "password"),
                },
              );
              setMessage(result.message);
              onEmailAction();
            })
          }
        >
          <EmailField />
          <PasswordField
            autoComplete="new-password"
            id="password"
            minLength={12}
            label="Password"
          />
          <FormFeedback error={error} message={message} />
          <button className="button" disabled={loading} type="submit">
            {loading ? "Creating account…" : "Create account"}
          </button>
        </form>
        <p className="auth-footer">
          Already registered? <a href="/login">Sign in</a>
        </p>
      </div>
    );
  }

  if (page === "login") {
    return (
      <div className="auth-card">
        <h2>Sign in</h2>
        <p className="muted">Use the email address on your account.</p>
        <form
          aria-busy={loading}
          onSubmit={(event) =>
            void submit(event, async (form) => {
              const result = await postAuth<{
                user: CurrentUser;
              }>("/api/v1/auth/login", {
                email: value(form, "email"),
                password: value(form, "password"),
              });
              onAuthenticated(result.user);
              const returnPath = safePostLoginPath(
                new URLSearchParams(window.location.search).get("returnTo"),
              );
              if (returnPath) {
                window.location.assign(returnPath);
              } else {
                setMessage(`You are signed in as ${result.user.email}.`);
              }
            })
          }
        >
          <EmailField />
          <PasswordField
            autoComplete="current-password"
            id="password"
            label="Password"
            minLength={1}
          />
          <FormFeedback error={error} message={message} />
          <button className="button" disabled={loading} type="submit">
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="auth-footer">
          <a href="/forgot-password">Forgot your password?</a>
        </p>
        <p className="auth-footer">
          Need to verify your email?{" "}
          <a href="/verify-email">Request a verification link</a>
        </p>
        <p className="auth-footer">
          Need an account? <a href="/register">Create one</a>
        </p>
      </div>
    );
  }

  if (page === "verify-email") {
    return token ? (
      <div className="auth-card">
        <h2>Verify your email</h2>
        <p className="muted">
          Submit the link from your account message to verify your address.
        </p>
        <form
          aria-busy={loading}
          onSubmit={(event) =>
            void submit(event, async () => {
              const result = await postAuth<{ message: string }>(
                "/api/v1/auth/verify-email",
                { token },
              );
              setMessage(result.message);
            })
          }
        >
          <FormFeedback error={error} message={message} />
          <button className="button" disabled={loading} type="submit">
            {loading ? "Checking link…" : "Verify email"}
          </button>
        </form>
        <p className="auth-footer">
          <a href="/login">Continue to sign in</a>
        </p>
      </div>
    ) : (
      <div className="auth-card">
        <h2>Request a verification link</h2>
        <p className="muted">
          Enter your account email. The response will not reveal account status.
        </p>
        <form
          aria-busy={loading}
          onSubmit={(event) =>
            void submit(event, async (form) => {
              const result = await postAuth<{ message: string }>(
                "/api/v1/auth/verification-request",
                { email: value(form, "email") },
              );
              setMessage(result.message);
              onEmailAction();
            })
          }
        >
          <EmailField />
          <FormFeedback error={error} message={message} />
          <button className="button" disabled={loading} type="submit">
            {loading ? "Requesting link…" : "Request verification"}
          </button>
        </form>
      </div>
    );
  }

  if (page === "forgot-password") {
    return (
      <div className="auth-card">
        <h2>Reset your password</h2>
        <p className="muted">
          The response does not reveal whether an account exists. If eligible,
          instructions will be available through the configured account channel.
        </p>
        <form
          aria-busy={loading}
          onSubmit={(event) =>
            void submit(event, async (form) => {
              const result = await postAuth<{ message: string }>(
                "/api/v1/auth/forgot-password",
                { email: value(form, "email") },
              );
              setMessage(result.message);
              onEmailAction();
            })
          }
        >
          <EmailField />
          <FormFeedback error={error} message={message} />
          <button className="button" disabled={loading} type="submit">
            {loading ? "Requesting reset…" : "Request password reset"}
          </button>
        </form>
        <p className="auth-footer">
          <a href="/login">Return to sign in</a>
        </p>
      </div>
    );
  }

  return token ? (
    <div className="auth-card">
      <h2>Choose a new password</h2>
      <p className="muted">Use at least 12 characters for your new password.</p>
      <form
        aria-busy={loading}
        onSubmit={(event) =>
          void submit(event, async (form) => {
            const result = await postAuth<{ message: string }>(
              "/api/v1/auth/reset-password",
              { token, password: value(form, "password") },
            );
            setMessage(result.message);
          })
        }
      >
        <PasswordField
          autoComplete="new-password"
          id="password"
          minLength={12}
          label="New password"
        />
        <FormFeedback error={error} message={message} />
        <button className="button" disabled={loading} type="submit">
          {loading ? "Updating password…" : "Update password"}
        </button>
      </form>
      <p className="auth-footer">
        <a href="/login">Return to sign in</a>
      </p>
    </div>
  ) : (
    <div className="auth-card">
      <h2>Password link required</h2>
      <p className="muted">Open a valid reset link or request a new one.</p>
      <a className="button" href="/forgot-password">
        Request a reset link
      </a>
    </div>
  );
}

function EmailField() {
  return (
    <>
      <label htmlFor="email">Email address</label>
      <input
        autoComplete="email"
        id="email"
        maxLength={254}
        name="email"
        required
        type="email"
      />
    </>
  );
}

function PasswordField({
  autoComplete,
  id,
  label,
  minLength,
}: {
  autoComplete: string;
  id: string;
  label: string;
  minLength: number;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="password-control">
        <input
          autoComplete={autoComplete}
          id={id}
          maxLength={128}
          minLength={minLength}
          name="password"
          required
          type={visible ? "text" : "password"}
        />
        <button
          aria-pressed={visible}
          className="password-toggle"
          onClick={() => setVisible((shown) => !shown)}
          type="button"
        >
          {visible ? "Hide password" : "Show password"}
        </button>
      </div>
      {minLength > 1 && (
        <p className="field-hint">Use at least {minLength} characters.</p>
      )}
    </>
  );
}

function FormFeedback({ error, message }: { error: string; message: string }) {
  return (
    <>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="form-success" role="status">
          {message}
        </p>
      )}
    </>
  );
}

function DevelopmentInbox({ revision }: { revision: number }) {
  const [messages, setMessages] = useState<DevelopmentEmailMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setMessages(await developmentInbox());
    } catch {
      setError(
        "Local inbox unavailable. Start the API in development and refresh.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    void developmentInbox()
      .then((currentMessages) => {
        if (active) {
          setMessages(currentMessages);
          setError("");
        }
      })
      .catch(() => {
        if (active) {
          setError(
            "Local inbox unavailable. Start the API in development and refresh.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [revision]);

  return (
    <section className="dev-inbox" aria-labelledby="dev-inbox-title">
      <div className="inbox-heading">
        <div>
          <p className="eyebrow">Development only</p>
          <h2 id="dev-inbox-title">Local account inbox</h2>
        </div>
        <button
          className="button button-secondary button-small"
          disabled={loading}
          onClick={() => void refresh()}
          type="button"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      <p className="muted">
        These messages are kept in memory for local testing. They are not sent
        to an email address.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!error && !loading && messages.length === 0 && (
        <p className="empty-inbox">No local account messages yet.</p>
      )}
      {messages.length > 0 && (
        <ul className="inbox-list">
          {messages.map((message) => {
            const verification = message.type === "email_verification";
            const destination = verification
              ? "/verify-email"
              : "/reset-password";
            return (
              <li key={message.id}>
                <div>
                  <strong>
                    {verification ? "Email verification" : "Password reset"}
                  </strong>
                  <span>{message.email}</span>
                </div>
                <a
                  href={`${destination}?token=${encodeURIComponent(message.token)}`}
                >
                  Open local link
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function value(form: FormData, name: string): string {
  const input = form.get(name);
  return typeof input === "string" ? input : "";
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error instanceof TypeError) {
      return "Unable to reach Evently. Check that the API is running and try again.";
    }
    return error.message;
  }
  return "The request could not be completed. Please try again.";
}
