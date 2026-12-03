import type { DetailProps } from "../types";
import { CallSettingsCard } from "../settings/CallSettingsCard";
import { OutboundDetail } from "./OutboundDetail";

export function CallDetail(props: DetailProps) {
  return <OutboundDetail {...props} config={(inbox, onChange) => <CallSettingsCard inbox={inbox} onChange={onChange} />} />;
}
