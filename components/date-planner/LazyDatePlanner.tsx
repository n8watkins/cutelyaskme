"use client";

import dynamic from "next/dynamic";

/** The planner from before asks, as a download of its own: someone opening an ask shouldn't have to wait for it. */
export const LazyDatePlanner = dynamic(() => import("./DatePlanner").then((module) => module.DatePlanner));
