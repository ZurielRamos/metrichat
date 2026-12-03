import type { DetailProps } from "../types";
import { EmailSettingsCard } from "../settings/EmailSettingsCard";
import { OutboundDetail } from "./OutboundDetail";

export function EmailDetail(props: DetailProps) {
  return <OutboundDetail {...props} config={(inbox, onChange) => <EmailSettingsCard inbox={inbox} onChange={onChange} />} />;
}
