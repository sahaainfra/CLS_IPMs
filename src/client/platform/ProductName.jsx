import { say } from "../../shared/words/say.js";
import "./layout.css";

export function ProductName() {
  return <strong className="productName">{say("en","CLS Infra ERP")}</strong>;
}
