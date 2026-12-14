import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const code = "rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]";

/** The admin's password lives in .env, and every restart puts it back, so there's no form to change it here. */
export function AdminPassword({ email }: { email: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>
          You sign in with <span className="font-medium text-foreground">{email}</span> and the admin password.
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        It&apos;s kept in <code className={code}>.env</code> as a hash, <code className={code}>ADMIN_PASSWORD_HASH</code>, and every
        restart puts it back. To change it, run <code className={code}>make admin-password</code> and then{" "}
        <code className={code}>make restart</code>.
      </CardContent>
    </Card>
  );
}
