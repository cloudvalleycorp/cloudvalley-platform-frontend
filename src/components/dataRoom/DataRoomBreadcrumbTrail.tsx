import { ChevronRight } from "lucide-react";
import { ActionLink } from "@/components/ds";
import styles from "@/components/dataRoom/dataRoom.module.css";
import type { DataRoomTreeNode } from "@/lib/dataRoomTree";

type Props = {
  rootLabel: string;
  path: DataRoomTreeNode[];
  onNavigate: (folderId: string | null) => void;
};

// Generaliza el breadcrumb inline que ya usa src/pages/DataRoom.tsx
// (founder) — mismo markup/comportamiento, factorizado para reusarlo del
// lado investor (InvestorCompany.tsx tab Data Room, InvestorDataRoom.tsx).
export function DataRoomBreadcrumbTrail({ rootLabel, path, onNavigate }: Props) {
  return (
    <nav aria-label="Ruta de carpetas" className={styles.crumbs}>
      <ActionLink asChild current={path.length === 0}>
        <button type="button" onClick={() => onNavigate(null)}>
          {rootLabel}
        </button>
      </ActionLink>
      {path.map((node, i) => (
        <span key={node.id} className={styles.crumb}>
          <ChevronRight className={styles.icon} aria-hidden="true" />
          <ActionLink asChild current={i === path.length - 1}>
            <button type="button" onClick={() => onNavigate(node.id)}>
              {node.name}
            </button>
          </ActionLink>
        </span>
      ))}
    </nav>
  );
}
