import type { DetailProps } from "../types";
import { OutboundDetail } from "./OutboundDetail";

/** SMS no tiene ajustes propios por ahora: solo nombre, automatizaciones y colaboradores. */
export function SmsDetail(props: DetailProps) {
  return <OutboundDetail {...props} />;
}
