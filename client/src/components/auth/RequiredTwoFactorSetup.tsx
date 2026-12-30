import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { TwoFactorEnroll } from "@/components/auth/TwoFactorEnroll";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";

/**
 * True from the moment the server asks for set-up until the page reloads. It stays true after the code is accepted,
 * so a background refresh of the account cannot take the backup codes off the screen before they are saved.
 */
export function useRequiredTwoFactorSetup(user: { twoFactorSetupRequired?: boolean } | null | undefined) {
  const [required, setRequired] = useState(false);
  useEffect(() => { if (user?.twoFactorSetupRequired) setRequired(true); }, [user?.twoFactorSetupRequired]);
  return required || !!user?.twoFactorSetupRequired;
}

export function RequiredTwoFactorSetup() {
  const { logout, isLoggingOut } = useAuth();
  return (
    <AuthFrame title="Set up two-factor sign-in" titleTestId="text-required-2fa-title"
      description="Your company now requires a code from your phone as well as your password. It takes about two minutes.">
      <TwoFactorEnroll onDone={() => window.location.reload()} />
      <Button variant="ghost" className="min-h-11 w-full" onClick={() => logout()} disabled={isLoggingOut} data-testid="button-2fa-setup-sign-out">
        <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />Sign out
      </Button>
    </AuthFrame>
  );
}
