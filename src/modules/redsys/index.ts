import { Module } from "@medusajs/framework/utils";
import RedsysModuleService from "./service";

export const REDSYS_MODULE = "redsys";

export default Module(REDSYS_MODULE, {
  service: RedsysModuleService,
});
