import Header from '../components/Header'
import EnquiryFooter from '../components/EnquiryFooter'
import ServicesIntro from '../components/services/ServicesIntro'
import ServiceDirectory from '../components/services/ServiceDirectory'
import KitchensSection from '../components/services/KitchensSection'
import WardrobesSection from '../components/services/WardrobesSection'
import CncSection from '../components/services/CncSection'
import FurnitureSection from '../components/services/FurnitureSection'
import FitOutsSection from '../components/services/FitOutsSection'
import ServicesClosing from '../components/services/ServicesClosing'

// Services overview page — eight approved sections in order, then the shared
// enquiry / footer composition.
export default function ServicesPage() {
  return (
    <div className="site">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="frame">
        <Header page="services" />
        <main id="main" tabIndex={-1}>
          <ServicesIntro />
          <ServiceDirectory />
          <KitchensSection />
          <WardrobesSection />
          <CncSection />
          <FurnitureSection />
          <FitOutsSection />
          <ServicesClosing />
        </main>
        <EnquiryFooter page="services" />
      </div>
    </div>
  )
}
