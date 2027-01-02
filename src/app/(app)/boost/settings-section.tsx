import { boostEmailSetup, boostEnabled } from "@/lib/boost/nudges";
import { BoostSwitch } from "./boost-client";

// The teammate boost switch on the Settings page. Callers check the person is an admin.
export async function BoostSettingsSection({ organizationId }: { organizationId: string }) {
  return <BoostSwitch enabled={await boostEnabled(organizationId)} missing={boostEmailSetup()} />;
}
