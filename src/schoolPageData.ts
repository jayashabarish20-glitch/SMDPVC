/// <reference types="vite/client" />
import primaryIntroImage3 from "../assests/images/Primary/primary intro image3 .jpeg";
import primaryIntroImage2 from "../assests/images/Primary/primary intro image2.jpeg";
import primaryIntroImage1 from "../assests/images/Primary/primary intro image1.jpeg";
import higherSecondaryIntroImage3 from "../assests/images/higher-secondary/highersecondary intro image3.jpeg";
import higherSecondaryIntroImage2 from "../assests/images/higher-secondary/highersecondary intro image2.jpeg";
import higherSecondaryIntroImage1 from "../assests/images/higher-secondary/highersecondary intro image1.jpeg";
import { campusImages } from "./data";

export type SchoolPageSection = {
  id: string;
  title: string;
  description: string;
  subsections?: string[];
};

export type SchoolPageConfig = {
  title: string;
  hero: {
    images: string[];
    slides: {
      badge: string;
      title: string;
      description: string;
    }[];
    firstSectionId: string;
  };
  sections: SchoolPageSection[];
};

export const schoolPages: Record<string, SchoolPageConfig> = {
  nursery: {
    title: "Nursery and Primary",
    hero: {
      images: [campusImages.hero[0], campusImages.sports, campusImages.principal],
      slides: [
        { badge: "Nursery and Primary", title: "A Warm Start to Learning", description: "Explore the Nursery and Primary section." },
        { badge: "Discover", title: "Room to Explore and Grow", description: "" },
        { badge: "Every Day", title: "Learning Through New Experiences", description: "" },
      ],
      firstSectionId: "nursery-about",
    },
    sections: [
      { id: "nursery-about", title: "About", description: "" },
      { id: "nursery-principal", title: "Principal", description: "" },
      { id: "nursery-classes", title: "Classes", description: "" },
      { id: "nursery-learning", title: "Learning Activities", description: "" },
      { id: "nursery-calendar", title: "Academic Calendar", description: "" },
      { id: "nursery-toppers", title: "Overall Toppers", description: "" },
      { id: "nursery-extracurricular", title: "Extracurricular Activities", description: "" },
      { id: "nursery-teachers", title: "Teachers", description: "" },
    ],
  },
  primary: {
    title: "Primary",
    hero: {
      images: [primaryIntroImage3, primaryIntroImage2, primaryIntroImage1],
      slides: [
        { badge: "Primary", title: "Building Strong Foundations", description: "Explore the Primary section." },
        { badge: "Learning", title: "Curiosity in Every Classroom", description: "" },
        { badge: "Growing", title: "Skills for the Next Step", description: "" },
      ],
      firstSectionId: "primary-about",
    },
    sections: [
      { id: "primary-about", title: "About Primary", description: "" },
      { id: "primary-principal", title: "Principal", description: "" },
      { id: "primary-classes", title: "Classes", description: "" },
      { id: "primary-learning", title: "Learning Activities", description: "" },
      { id: "primary-calendar", title: "Academic Calendar", description: "" },
      { id: "primary-toppers", title: "Overall Toppers", description: "" },
      { id: "primary-extracurricular", title: "Extracurricular Activities", description: "" },
      { id: "primary-teachers", title: "Teachers", description: "" },
    ],
  },
  "higher-secondary": {
    title: "Higher Secondary",
    hero: {
      images: [
        higherSecondaryIntroImage3,
        higherSecondaryIntroImage2,
        higherSecondaryIntroImage1,
      ],
      slides: [
        { badge: "Higher Secondary", title: "Preparing for What Comes Next", description: "Explore the Higher Secondary section." },
        { badge: "Academic Journey", title: "Focus, Discover, Develop", description: "" },
        { badge: "Student Life", title: "Learning Beyond the Classroom", description: "" },
      ],
      firstSectionId: "higher-about",
    },
    sections: [
      { id: "higher-about", title: "About", description: "" },
      { id: "higher-principal", title: "Principal", description: "" },
      {
        id: "higher-courses",
        title: "Courses Offered",
        description: "",
      },
      { id: "higher-classes", title: "Classes", description: "" },
      { id: "higher-academic-information", title: "Academic Information", description: "" },
      { id: "higher-achievers", title: "Achievers", description: "" },
      { id: "higher-alumni", title: "Alumni Details", description: "" },
      { id: "higher-sports", title: "Sports Categories", description: "" },
      { id: "higher-sports-achievements", title: "Sports Achievements", description: "" },
      { id: "higher-clubs", title: "Clubs", description: "" },
      { id: "higher-extracurricular", title: "Extracurricular Activities", description: "" },
      { id: "higher-teachers", title: "Teachers", description: "" },
    ],
  },
};
