import {
  Truck,
  IndianRupee,
  Users,
  Shield,
  Check,
  HardHat,
} from "lucide-react";
export const scanTargets =
  /** @type {Array<[string,string,string,typeof Truck,string]>} */ ([
    [
      "grn",
      "Material receipt (GRN)",
      "Truck, challan and material",
      Truck,
      "inventory",
    ],
    [
      "invoice",
      "Supplier invoice",
      "Photo of the bill",
      IndianRupee,
      "procurement",
    ],
    ["identity", "ID proof", "Worker or visitor ID card", Users, "hr"],
    [
      "gate",
      "Gate entry (security)",
      "Vehicle, person and pass",
      Shield,
      "safety",
    ],
    ["inspection", "Inspection", "Quality check photo", Check, "quality"],
    [
      "progress",
      "Site progress or incident",
      "Daily progress or safety issue",
      HardHat,
      "site",
    ],
  ]).map(([id, labelKey, hintKey, icon, permission]) => ({
    id,
    labelKey,
    hintKey,
    icon,
    permission,
    flag: "scan",
    route: "/" + permission + "/" + id,
  }));
