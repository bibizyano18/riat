import { statusNames } from "../../lib/client/constants";
import type { Status } from "../../lib/client/types";
import styles from "../../app/page.module.css";

export default function Badge({ status }: { status: Status }) {
  return <span className={styles.badge}>{statusNames[status]}</span>;
}
