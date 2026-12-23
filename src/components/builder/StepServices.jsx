import Picture from '../Picture'
import { ChoiceCard } from './BuilderFields'
import { SERVICE_DEFINITIONS } from '../../../shared/builder-schema.js'
import { SERVICE_MEDIA } from '../../data/builder'

export default function StepServices({ services, onToggle }) {
  return (
    <div className="step" key="step-2">
      <p className="step__intro">
        Select all the services you need. You will configure each one separately on the next step —
        nothing is lost when you move between them.
      </p>
      <div className="step__tiles step__tiles--services" role="group" aria-label="Services">
        {SERVICE_DEFINITIONS.map((item, index) => {
          const media = SERVICE_MEDIA[item.key]
          const selected = services.includes(item.key)
          const isLast = index === SERVICE_DEFINITIONS.length - 1
          const sizes = isLast
            ? '(max-width: 1040px) 92vw, 620px'
            : '(max-width: 1040px) 46vw, 300px'
          return (
            <ChoiceCard
              key={item.key}
              type="checkbox"
              name="services"
              value={item.key}
              checked={selected}
              onChange={(checked) => onToggle(item.key, checked)}
              title={item.label}
              description={item.description}
              media={
                <span className="tile-photo">
                  <Picture slug={media.photo} sizes={sizes} alt={media.alt} />
                </span>
              }
            />
          )
        })}
      </div>
      <p className="step__note">
        {services.length === 0
          ? 'No services selected yet.'
          : `${services.length} ${services.length === 1 ? 'service' : 'services'} selected — you can change this at any time.`}
      </p>
    </div>
  )
}
