import BrandMark from "@/components/BrandMark";
import { LoginForm } from "@/components/SignIn";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-dynamic";

export default function Login() {
  return (
    <main className="login">
      <div className="login-card">
        <BrandMark size={56} />
        <p className="login-kicker">{BRAND.company} {BRAND.team.toLowerCase()} team</p>
        <h1>{BRAND.product}</h1>
        <LoginForm />
      </div>
    </main>
  );
}
