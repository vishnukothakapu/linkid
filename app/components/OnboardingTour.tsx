"use client";

import { useEffect } from "react";
import { driver } from "driver.js";
import "driver.js/dist/driver.css";
import "./OnboardingTour.css";

export default function OnboardingTour() {
  useEffect(() => {
    if (localStorage.getItem("linkid_tour_done")) return;

    const driverObj = driver({
      showProgress: true,
      allowClose: true,
      // overlayOpacity: 0.6,
      overlayOpacity: 0.65,
      overlayColor: "#05040d",
      popoverClass: "linkid-tour-popover",
      steps: [
        {
          element: "#hero",
          popover: {
            title: "Welcome to LinkId",
            description: "Claim one clean link for your GitHub,LinkedIn,Portfolio and resume.",
          },
        },
        {
          element: "#features",
          popover: {
            title: "Features",
            description: "A brief overview of all features of LinkID",
          },
        },
        {
          element: "#demo",
          popover: {
            title: "Live Demo",
            description: "A preview of how it will look on profile",
          },
        },
        {
          element: "#how",
          popover: {
            title: "Get Started",
            description: "Create your account and start instantly.",
          },
        },
      ],
      onDestroyed: () => {
        localStorage.setItem("linkid_tour_done", "true");
      },
    });

    driverObj.drive();
  }, []);

  return null;
}
