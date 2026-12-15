/**
 * Ordem das categorias da prescricao e icones por nome. Compartilhado entre a
 * PrescricaoPage e a busca global (antes definidos dentro da pagina).
 */
import type React from "react";
import {
  UtensilsCrossed, Droplets, FlaskConical, Pill, Shield, AlertTriangle,
  Wind, TestTube, ClipboardList, FileText, Syringe, Zap,
} from "lucide-react";
import type { PrescriptionCategory } from "@/data/medicationsDatabase";

export const CATEGORY_ICONS: Record<string, React.ElementType> = {
  UtensilsCrossed, Droplets, FlaskConical, Pill, Shield, AlertTriangle,
  Wind, TestTube, ClipboardList, FileText, Syringe, Zap,
};

export const TAB_ORDER: PrescriptionCategory[] = [
  'nutrition', 'hydration', 'replacement', 'medication', 'antimicrobial',
  'high_alert', 'inhalation', 'hemotherapy', 'care', 'nonstandard',
];
