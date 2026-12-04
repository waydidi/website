import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicFooter } from "@/components/public-footer";
import { BookingFlow } from "@/components/home/booking-flow";
import { Breadcrumbs, JsonLd, breadcrumbSchema, SHARE_IMAGE, destinationShareImage } from "@/components/seo";
import { destinations, SITE_URL } from "@/lib/public-content";
import { multiCityEnabled } from "@/lib/multi-city-server";
import { CitySections } from "@/components/city/city-sections";
import { fromPrice, listPackages, type PackageView } from "@/lib/packages";
import { publishedTransferRoutes, transferPagesEnabled } from "@/lib/transfer-routes-server";

export function generateStaticParams(){return destinations.map(({slug})=>({slug}))}

export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
  const {slug}=await params;const d=destinations.find(x=>x.slug===slug);if(!d)return{};
  const title=d.seoTitle??`Private transfers in ${d.name} | Waydidi`;const description=d.seoDescription??d.intro;const url=`${SITE_URL}/destinations/${d.slug}`;
  return{title,description,alternates:{canonical:url},openGraph:{title,description,url,type:"website",images:[d.image?destinationShareImage(d.slug,d.name):SHARE_IMAGE]}};
}

// A city page is the header, the hero (photo, headline and booking form), the sections in components/city/city-sections.tsx
// (laid out like Daytrip's city page) and the footer.
export default async function DestinationPage({params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;const d=destinations.find(x=>x.slug===slug);if(!d)notFound();
  const crumbs=[{name:"Home",path:"/"},{name:"Destinations",path:"/destinations"},{name:d.name,path:`/destinations/${d.slug}`}];
  const schemas:object[]=[breadcrumbSchema(crumbs),{"@context":"https://schema.org","@type":"TaxiService",name:`Waydidi private transfers in ${d.name}`,description:d.seoDescription??d.intro,url:`${SITE_URL}/destinations/${d.slug}`,provider:{"@type":"Organization",name:"Waydidi",url:SITE_URL},areaServed:{"@type":"City",name:d.name,containedInPlace:{"@type":"Country",name:"Thailand"}}}];
  const [priced, publishedPackages] = await Promise.all([
    publishedTransferRoutes().catch(()=>[]),
    listPackages({ publishedOnly: true }).catch(()=>[] as PackageView[]),
  ]);
  return <BookingFlow multiCity={multiCityEnabled()} hero={{title:d.h1??`Private transfers in ${d.name}`,subtitle:d.intro,image:d.image,homeSpacing:true,top:<Breadcrumbs crumbs={crumbs} className="text-white"/>}}><main className="bg-white text-plum">
  <JsonLd data={schemas}/>
  <CitySections
    d={d}
    priced={priced}
    routePages={transferPagesEnabled()}
    publishedPackages={publishedPackages.map((pkg) => ({
      slug: pkg.slug,
      city: pkg.city,
      name: pkg.name,
      fromPriceThb: fromPrice(pkg),
    }))}
  />
  <PublicFooter/>
</main></BookingFlow>}
