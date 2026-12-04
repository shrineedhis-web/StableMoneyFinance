import BrandMark from "@/components/BrandMark";
import LoginForm from "@/components/LoginForm";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="login">
      <div className="login-card">
        <BrandMark size={56} />
        <p className="login-kicker">{BRAND.company} · {BRAND.team} team</p>
        <h1>{BRAND.product}</h1>
        <p>See what&apos;s due for the month-end close, update tasks, and stay in sync with Slack.</p>
        {error && <p className="login-error">{error}</p>}
        <LoginForm slackEnabled={!!process.env.SLACK_CLIENT_ID} codeEnabled={!!process.env.TEAM_CODE} company={BRAND.company} />
      </div>
    </main>
  );
}
