import {createOrderRight,orderFlag,orderPath} from "../../../shared/workOrders.js";
import {
  registrationFlag,
  registerPath,
  changesPath,
  registerRight,
} from "../../../shared/registration.js";
import { subcontractorView } from "../../../shared/subcontracts.js";
import { lazy } from "react";
import {
  comparisonPath,
  ctrFlag,
  homeFlag,
  openingPath,
  optionsPath,
  subHomePath,
  subHomeView,
  workOrderView,
} from "../../../shared/subcontracts.js";
export const ctrPages = [
 ...["measurement-abstract","ready-to-bill","ncr-holds","sub-bills/new"].map((page,i)=>({path:"/ctr/"+page,label:["Abstract of quantities","Ready to bill","NCR holds","New bill"][i],permission:i===3?"ctr.jms.check":"ctr.jms.view",flag:"ff.ctr.p1709",icon:"folder",Page:lazy(()=>import("./Abstract"))})),
  ...["measurements","measurements/new","measurement-books"].map((page,i)=>({path:"/ctr/"+page,label:["Measurements","New measurement","Measurement books"][i],permission:i===1?"ctr.jms.create":"ctr.jms.view",flag:"ff.ctr.p1707",icon:"folder",Page:lazy(()=>import("./Measurements"))})),
  ...[false, true].map(create=>({
    path:orderPath+(create?"/new":""),
    label:create?"New work order":"Work orders",
    permission:create?createOrderRight:workOrderView,
    flag:orderFlag,
    icon:"folder",
    Page:lazy(()=>import("./WorkOrders"))
  })),
  {
    path: "/ctr/work-rfqs",
    label: "Work RFQs",
    permission: workOrderView,
    flag: "ff.ctr.p1705",
    icon: "folder",
    Page: lazy(() => import("./WorkPackages")),
  },
  {
    path: "/ctr/sub-dashboard",
    label: "Subcontractor dashboard",
    permission: subcontractorView,
    flag: "ff.ctr.p1704",
    icon: "folder",
    Page: lazy(() => import("./SubDashboard")),
  },
  ...[
    [registerPath, "Subcontractors", subcontractorView],
    [registerPath + "/new", "Add subcontractor", registerRight],
    [changesPath, "Subcontractor changes", subcontractorView],
  ].map(([path, label, permission]) => ({
    path,
    label,
    permission,
    flag: registrationFlag,
    icon: "folder",
    Page: lazy(() => import("./Registration")),
  })),
  {
    path: subHomePath,
    label: "Subcontracts dashboard",
    permission: subHomeView,
    flag: homeFlag,
    icon: "folder",
    Page: lazy(() => import("./SubHomePage")),
  },
  {
    path: comparisonPath,
    label: "Budget and work orders",
    permission: subHomeView,
    flag: homeFlag,
    icon: "folder",
    Page: lazy(() => import("./BudgetComparisonPage")),
  },
  {
    path: openingPath,
    label: "Work orders placed before the ERP",
    permission: workOrderView,
    flag: ctrFlag,
    icon: "folder",
    Page: lazy(() => import("./OpeningWorkOrders")),
  },
  {
    path: optionsPath,
    label: "Options and taxes",
    permission: subHomeView,
    flag: ctrFlag,
    icon: "folder",
    Page: lazy(() => import("./Options")),
  },
];
