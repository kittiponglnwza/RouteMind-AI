import React, { useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  Compass,
  Copy,
  ExternalLink,
  MapPin,
  Route,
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
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showGoogleSetup, setShowGoogleSetup] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);

  const callbackUrl =
    auth?.redirectUri ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/api/auth/google/callback`
      : 'http://localhost:3001/api/auth/google/callback');

  const handleQuickLogin = async () => {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await api.quickLogin();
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

  const googleReady = Boolean(auth?.oauthConfigured);

  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <div className="mx-auto flex min-h-dvh max-w-[980px] items-center px-4 py-8 sm:px-6 sm:py-10">
        <div className="grid w-full grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-center lg:gap-12">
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
                กดเข้าสู่ระบบได้ทันที ไม่ต้องสมัครสมาชิกก่อน เพื่อบันทึกพิกัดต้นทาง เทียบเส้นทาง BTS / MRT และจัดการตารางวันทำงาน
              </p>
            </div>

            <ul className="divide-y divide-line border-y border-line text-sm">
              <li className="flex items-start gap-3 py-3.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <p className="font-medium text-fg">อ้างอิงพิกัดต้นทางและสถานีใกล้ที่สุด</p>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    เลือกสถานีรถไฟฟ้าหรือใช้ GPS เพื่อคำนวณระยะทางและค่าโดยสารตามจุดเริ่มต้นของคุณ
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
                    เชื่อม Google เพื่อบันทึกวันทำงานลงปฏิทินโดยตรง หรือส่งออกเป็นไฟล์ .ics ได้ทันที
                  </p>
                </div>
              </li>
            </ul>
          </section>

          {/* 1-Click Auth Card */}
          <section
            aria-label="เข้าสู่ระบบ RouteMind AI"
            className="min-w-0 space-y-5 rounded-2xl border border-line bg-card p-6 sm:p-7"
          >
            <div className="space-y-1">
              <h2 className="text-lg font-medium text-fg">เข้าสู่ระบบ</h2>
              <p className="text-xs leading-5 text-fg-muted">
                {googleReady
                  ? 'เลือกเข้าสู่ระบบด้วย Google เพื่อเชื่อมปฏิทิน หรือเข้าใช้งานทันที'
                  : 'กดเข้าสู่ระบบใช้งานได้ทันที ไม่ต้องสมัครสมาชิก'}
              </p>
            </div>

            {serverError && (
              <div
                role="alert"
                className="rounded-xl border border-danger/40 bg-danger/10 p-3.5 text-xs text-danger"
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
                className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-xs text-warn"
              >
                {initialNotice}
              </div>
            )}

            {errorMessage && (
              <p
                role="alert"
                className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-xs text-danger"
              >
                {errorMessage}
              </p>
            )}

            <div className="space-y-3">
              {googleReady ? (
                <>
                  <a
                    href={googleSignInUrl}
                    className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-accent px-4 text-sm font-medium text-ink transition-colors hover:bg-accent/90"
                  >
                    <GoogleLogo />
                    <span>เข้าสู่ระบบด้วย Google</span>
                  </a>

                  <button
                    type="button"
                    disabled={submitting || Boolean(serverError)}
                    onClick={() => void handleQuickLogin()}
                    className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-well px-4 text-sm font-medium text-fg transition-colors hover:border-accent/60 hover:bg-sidebar disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>{submitting ? 'กำลังเข้าสู่ระบบ' : 'เข้าใช้งานทันที (ยังไม่เชื่อม Google)'}</span>
                    <ArrowRight className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={submitting || Boolean(serverError)}
                    onClick={() => void handleQuickLogin()}
                    className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-ink transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>{submitting ? 'กำลังเข้าสู่ระบบ' : 'เข้าสู่ระบบใช้งานทันที'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="flex items-center gap-3 text-xs text-fg-muted">
                    <span className="h-px flex-1 bg-line" />
                    <span>หรือเชื่อม Google</span>
                    <span className="h-px flex-1 bg-line" />
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowGoogleSetup((v) => !v)}
                    aria-expanded={showGoogleSetup}
                    className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-line bg-well px-3.5 text-sm text-fg-muted transition-colors hover:border-accent/50 hover:text-fg"
                  >
                    <span className="flex items-center gap-2.5">
                      <GoogleLogo />
                      <span>เข้าสู่ระบบด้วย Google</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
                      <span>รอใส่คีย์</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${showGoogleSetup ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {showGoogleSetup && (
                    <div className="space-y-2.5 rounded-xl border border-line bg-well p-3.5 text-xs leading-5 text-fg-muted">
                      <p className="text-fg">
                        Google บังคับให้สร้าง OAuth Client ID ก่อนเปิดปุ่มล็อกอินด้วย Google
                      </p>
                      <ol className="list-decimal space-y-1 pl-4">
                        <li>
                          สร้าง Web OAuth Client ที่{' '}
                          <a
                            href="https://console.cloud.google.com/apis/credentials"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-accent hover:underline"
                          >
                            Google Cloud Console
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </li>
                        <li>
                          เพิ่ม <code className="font-heading text-fg">GOOGLE_CLIENT_ID</code> และ{' '}
                          <code className="font-heading text-fg">GOOGLE_CLIENT_SECRET</code> ใน Vercel
                          Environment Variables แล้ว Redeploy
                        </li>
                      </ol>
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
          </section>
        </div>
      </div>
    </div>
  );
}
