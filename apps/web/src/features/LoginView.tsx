import React, { useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Route,
  User,
} from 'lucide-react';
import { type AuthStatusResponse, api, googleSignInUrl } from '../lib/api';

function GoogleLogo() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
      />
    </svg>
  );
}

export function LoginView({
  auth,
  initialNotice,
  serverError,
  onSignedIn,
  onRetryConnection,
}: {
  auth: AuthStatusResponse | null;
  initialNotice: string | null;
  serverError: string | null;
  onSignedIn: () => Promise<void>;
  onRetryConnection: () => Promise<void>;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showGoogleSetup, setShowGoogleSetup] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);

  const callbackUrl =
    auth?.redirectUri ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/api/auth/google/callback`
      : 'http://localhost:3001/api/auth/google/callback');

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await api.registerWithEmail({
          email: email.trim(),
          password,
          displayName: displayName.trim() || undefined,
        });
      } else {
        await api.loginWithEmail({
          email: email.trim(),
          password,
        });
      }
      await onSignedIn();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCallback = async () => {
    try {
      await navigator.clipboard.writeText(callbackUrl);
      setCopiedRedirect(true);
      setTimeout(() => setCopiedRedirect(false), 2000);
    } catch {
      // Ignore clipboard rejection in restricted contexts
    }
  };

  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <div className="mx-auto flex min-h-dvh max-w-[1000px] items-center px-4 py-8 sm:px-6 sm:py-10">
        <div className="grid w-full grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-10">
          {/* Brand & Context Column */}
          <section className="min-w-0 space-y-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-ink">
                <Compass className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-heading text-base font-medium leading-tight text-fg">
                  RouteMind AI
                </p>
                <p className="text-xs text-fg-muted">Job Hunter &amp; Route Planner</p>
              </div>
            </div>

            <div className="space-y-3">
              <h1 className="text-2xl font-medium leading-snug tracking-tight text-fg sm:text-[32px] sm:leading-tight">
                เข้าสู่ระบบเพื่อวางแผนงาน และเส้นทางในกรุงเทพฯ
              </h1>
              <p className="max-w-lg text-sm leading-6 text-fg-muted">
                บันทึกพิกัดต้นทาง เปรียบเทียบเส้นทาง BTS / MRT และเก็บตารางวันทำงานไว้กับบัญชีของคุณ
              </p>
            </div>

            <ul className="divide-y divide-line border-y border-line text-sm">
              <li className="flex items-start gap-3 py-3.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <p className="font-medium text-fg">อ้างอิงพิกัดต้นทางและสถานีใกล้ที่สุด</p>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    เลือกสถานีรถไฟฟ้าหรือใช้ GPS เพื่อคำนวณระยะทางและค่าโดยสารจริงตามจุดเริ่มต้นของคุณ
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 py-3.5">
                <Route className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <p className="font-medium text-fg">เปรียบเทียบความคุ้มค่าหลังหักค่าเดินทาง</p>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    ดูรายได้สุทธิต่อวันและเส้นทางบนแผนที่แยกตามประกาศงานต้นทาง
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 py-3.5">
                <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <div>
                  <p className="font-medium text-fg">บันทึกวันทำงานลง Google Calendar</p>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    เข้าสู่ระบบด้วย Google เพื่อเพิ่มวันทำงานลงปฏิทินโดยตรง หรือส่งออกเป็นไฟล์ .ics ได้ทันที
                  </p>
                </div>
              </li>
            </ul>
          </section>

          {/* Auth Card */}
          <section
            aria-label="เข้าสู่ระบบ RouteMind AI"
            className="min-w-0 rounded-2xl border border-line bg-card p-5 sm:p-7"
          >
            {/* Mode Toggle */}
            <div
              role="tablist"
              aria-label="เลือกรูปแบบบัญชี"
              className="grid grid-cols-2 rounded-xl border border-line bg-well p-1 text-sm"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setErrorMessage(null);
                }}
                className={`min-h-10 cursor-pointer rounded-lg px-3 font-medium transition-colors ${
                  mode === 'login'
                    ? 'bg-card text-fg ring-1 ring-inset ring-line'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                เข้าสู่ระบบ
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setErrorMessage(null);
                }}
                className={`min-h-10 cursor-pointer rounded-lg px-3 font-medium transition-colors ${
                  mode === 'register'
                    ? 'bg-card text-fg ring-1 ring-inset ring-line'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                สมัครสมาชิก
              </button>
            </div>

            {serverError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-danger/40 bg-danger/10 p-3.5 text-xs text-danger"
              >
                <p>{serverError}</p>
                <button
                  type="button"
                  onClick={() => void onRetryConnection()}
                  className="mt-2 cursor-pointer font-medium text-fg underline"
                >
                  ลองเชื่อมต่ออีกครั้ง
                </button>
              </div>
            )}

            {initialNotice && !serverError && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-warn/40 bg-warn/10 p-3 text-xs text-warn"
              >
                {initialNotice}
              </div>
            )}

            {/* Google OAuth Sign-In */}
            <div className="mt-5 space-y-2.5">
              {auth?.oauthConfigured ? (
                <a
                  href={googleSignInUrl}
                  className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-well px-4 text-sm font-medium text-fg transition-colors hover:border-accent/60 hover:bg-sidebar"
                >
                  <GoogleLogo />
                  <span>เข้าสู่ระบบด้วย Google</span>
                </a>
              ) : (
                <>
                  <button
                    type="button"
                    disabled
                    className="flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2.5 rounded-xl border border-line bg-well/60 px-4 text-sm font-medium text-fg-muted"
                  >
                    <GoogleLogo />
                    <span>เข้าสู่ระบบด้วย Google (ยังไม่ได้ตั้งค่าคีย์)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGoogleSetup((v) => !v)}
                    aria-expanded={showGoogleSetup}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-1 py-1 text-xs text-fg-muted hover:text-accent"
                  >
                    <span>วิธีเปิดใช้ Google Login และ Google Calendar</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${showGoogleSetup ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {showGoogleSetup && (
                    <div className="space-y-2 rounded-xl border border-line bg-well p-3 text-xs leading-5 text-fg-muted">
                      <p>
                        ตั้งค่า Environment Variables บนเซิร์ฟเวอร์หรือ Vercel เพียง 2 ตัว:{' '}
                        <code className="font-heading text-fg">GOOGLE_CLIENT_ID</code> และ{' '}
                        <code className="font-heading text-fg">GOOGLE_CLIENT_SECRET</code>
                      </p>
                      <div>
                        <p className="text-[11px] text-fg-muted">Authorized Redirect URI:</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <code className="min-w-0 flex-1 truncate rounded border border-line bg-card px-2 py-1 font-heading text-[11px] text-fg">
                            {callbackUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyCallback()}
                            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded border border-line bg-card px-2 text-[11px] text-fg hover:border-accent"
                          >
                            {copiedRedirect ? (
                              <>
                                <Check className="h-3 w-3 text-success" aria-hidden="true" />
                                <span>คัดลอกแล้ว</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>คัดลอก</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Divider */}
            <div className="my-5 flex items-center gap-3 text-xs text-fg-muted">
              <span className="h-px flex-1 bg-line" />
              <span>หรือใช้อีเมลและรหัสผ่าน</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            {/* Email & Password Form */}
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {mode === 'register' && (
                <label className="block space-y-1.5 text-sm">
                  <span className="text-xs font-medium text-fg-muted">ชื่อที่แสดง</span>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="เช่น กิตติพงศ์"
                      autoComplete="name"
                      className="min-h-11 w-full rounded-xl border border-line bg-well pl-9 pr-3 text-sm text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                    />
                  </div>
                </label>
              )}

              <label className="block space-y-1.5 text-sm">
                <span className="text-xs font-medium text-fg-muted">อีเมล</span>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
                    aria-hidden="true"
                  />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                    className="min-h-11 w-full rounded-xl border border-line bg-well pl-9 pr-3 text-sm text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                </div>
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="text-xs font-medium text-fg-muted">รหัสผ่าน</span>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
                    aria-hidden="true"
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'register' ? 6 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'อย่างน้อย 6 ตัวอักษร' : 'กรอกรหัสผ่าน'}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    className="min-h-11 w-full rounded-xl border border-line bg-well pl-9 pr-10 text-sm text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                    className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-fg-muted hover:text-fg"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </label>

              {errorMessage && (
                <p
                  role="alert"
                  className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-xs text-danger"
                >
                  {errorMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || Boolean(serverError)}
                className="min-h-11 w-full cursor-pointer rounded-xl bg-accent px-4 text-sm font-medium text-ink transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting
                  ? mode === 'register'
                    ? 'กำลังสร้างบัญชี'
                    : 'กำลังเข้าสู่ระบบ'
                  : mode === 'register'
                  ? 'สมัครสมาชิกและเข้าสู่ระบบ'
                  : 'เข้าสู่ระบบ'}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-fg-muted">
              {mode === 'login' ? (
                <>
                  ยังไม่มีบัญชี?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setErrorMessage(null);
                    }}
                    className="cursor-pointer font-medium text-accent hover:underline"
                  >
                    สมัครสมาชิก
                  </button>
                </>
              ) : (
                <>
                  มีบัญชีอยู่แล้ว?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMessage(null);
                    }}
                    className="cursor-pointer font-medium text-accent hover:underline"
                  >
                    เข้าสู่ระบบ
                  </button>
                </>
              )}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
