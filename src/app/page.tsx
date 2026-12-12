import { Hero } from "@/components/home/Hero";
import { SearchBand } from "@/components/home/SearchBand";
import { FeaturedFabrics } from "@/components/home/FeaturedFabrics";
import { PopularCategories } from "@/components/home/PopularCategories";
import { WhyMishmishah } from "@/components/home/WhyMishmishah";
import { BecomeSeller } from "@/components/home/BecomeSeller";
import { MobileHome } from "@/components/mobile/MobileHome";

/* under 1024 px the phone's own home (`MobileHome`); at 1024 and over, desktop's, as ever */
export default function HomePage() {
  return (
    <>
      <div className="lg:hidden">
        <MobileHome />
      </div>
      <div className="[@media(max-width:1023.98px)]:hidden">
        <Hero />
        <SearchBand />
        <FeaturedFabrics />
        <PopularCategories />
        <WhyMishmishah />
        <BecomeSeller />
      </div>
    </>
  );
}
