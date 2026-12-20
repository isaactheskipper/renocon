import Header from '../components/Header'
import EnquiryFooter from '../components/EnquiryFooter'
import AboutIntro from '../components/about/AboutIntro'
import OurStory from '../components/about/OurStory'
import WhatDefines from '../components/about/WhatDefines'
import Capabilities from '../components/about/Capabilities'
import ClosingStatement from '../components/about/ClosingStatement'

// About page — five sections, then the shared enquiry / footer composition.
export default function AboutPage() {
  return (
    <div className="site">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="frame">
        <Header page="about" />
        <main id="main" tabIndex={-1}>
          <AboutIntro />
          <OurStory />
          <WhatDefines />
          <Capabilities />
          <ClosingStatement />
        </main>
        <EnquiryFooter page="about" />
      </div>
    </div>
  )
}
