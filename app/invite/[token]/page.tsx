import BrandMark from "@/components/BrandMark";
import { SetPasswordForm } from "@/components/SignIn";
import { BRAND } from "@/lib/brand";
import { inviteInfo } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await inviteInfo(token);
  return (
    <main className="login">
      <div className="login-card">
        <BrandMark size={56} />
        <p className="login-kicker">{BRAND.company} {BRAND.team.toLowerCase()} team</p>
        <h1>{info ? "Set up your account" : "Link expired"}</h1>
        {info ? (
          <SetPasswordForm token={token} name={info.name} email={info.email} />
        ) : (
          <>
            <p>This sign-in link has expired or was already used. Ask your finance admin to send you a new one.</p>
            <a className="btn" href="/login">Go to sign in</a>
          </>
        )}
      </div>
    </main>
  );
}
