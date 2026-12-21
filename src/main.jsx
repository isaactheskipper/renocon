import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles/base.css'
import './styles/header.css'
import './styles/hero.css'
import './styles/about.css'
import './styles/projects.css'
import './styles/projects-page.css'
import './styles/services.css'
import './styles/craft.css'
import './styles/footer.css'
import './styles/services-shared.css'
import './styles/services-intro.css'
import './styles/services-directory.css'
import './styles/services-kitchens.css'
import './styles/services-wardrobes.css'
import './styles/services-cnc.css'
import './styles/services-furniture.css'
import './styles/services-fitouts.css'
import './styles/services-closing.css'
import './styles/about-intro.css'
import './styles/about-story.css'
import './styles/about-defines.css'
import './styles/about-capabilities.css'
import './styles/about-closing.css'
import './styles/page-transition.css'
import './styles/contact.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
