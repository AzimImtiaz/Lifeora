import { useState } from 'react'
import { useAppearance } from '../appearance/context'
import { Choice, Colors, Slider, Switches, Tiles } from '../appearance/controls'
import { fontStack, lookOf } from '../appearance/engine'
import { isInstalled } from '../appearance/fontCheck'
import * as P from '../appearance/preferences'
import { Preview } from '../appearance/Preview'
import { Field, Form } from '../components/form'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { Segments } from '../components/Tabs'
import { BackLink, Card, Failure, PageHeader } from '../components/ui'
import { asDataUrl, preparePhoto } from '../lib/picture'
import { attempt } from '../lib/useRemote'
import { useAction } from '../lib/useAction'

type Prefs = P.Preferences
type Change = (part: Partial<Prefs>) => void
interface SectionProps {
  prefs: Prefs
  change: Change
}
const SECTIONS = { themes: 'Themes', typography: 'Typography', colors: 'Colors', background: 'Background', animations: 'Animations', layout: 'Layout', components: 'Components' }
type Section = keyof typeof SECTIONS

const mapValues = <K extends string, V, R>(record: Record<K, V>, make: (key: K, value: V) => R) => Object.fromEntries((Object.entries(record) as [K, V][]).map(([key, value]) => [key, make(key, value)])) as Record<K, R>
const swatchOf = (prefs: Prefs, light: boolean) => {
  const { vars } = lookOf(prefs, light)
  return [vars['--bg'] ?? '', vars['--surface'] ?? '', vars['--ink'] ?? '', vars['--accent'] ?? '']
}

export function Personalization() {
  const appearance = useAppearance()
  const { prefs: applied, draft, setDraft, apply, save, themes, image, systemIsLight, signedIn } = appearance
  const [section, setSection] = useState<Section>('themes')
  const [notice, setNotice] = useState<string>()
  const { busy, failure, run } = useAction()
  const prefs = draft?.prefs ?? applied
  const dirty = draft !== null && (draft.picture !== undefined || !P.samePreferences(draft.prefs, applied))
  const change: Change = (part) => {
    setNotice(undefined)
    setDraft({ ...draft, prefs: { ...prefs, ...part } })
  }
  const shown = draft?.picture?.url ?? (prefs.image ? image : undefined)
  const saved = signedIn ? 'Saved to your account.' : 'Saved in this browser.'
  const act = async (work: () => Promise<void>, message: string) => {
    setNotice(undefined)
    if (await run(work)) setNotice(message)
  }
  const saveThemes = (next: P.SavedTheme[]) => save(applied, next)

  return (
    <>
      <BackLink to="/settings">Settings</BackLink>
      <PageHeader title="Personalization" summary="Try a look in the preview, then apply it to every page." />
      <div className="studio-sections">
        <Segments label="Section" options={SECTIONS} value={section} onChange={setSection} />
      </div>
      <div className="studio">
        <div className="stack">
          {section === 'themes' && (
            <>
              <Card title="Theme">
                <Tiles
                  label="Colors of the whole app"
                  tiles={mapValues(P.THEMES, (theme, label) => ({ label, colors: swatchOf({ ...prefs, theme, pageColor: null, background: 'plain' }, systemIsLight) }))}
                  value={prefs.theme}
                  onChange={(theme) => change({ theme, pageColor: null })}
                />
                {prefs.theme === 'custom' && (
                  <Colors
                    label="Your theme"
                    colors={[
                      { label: 'Page', value: prefs.customBackground, onChange: (customBackground) => change({ customBackground }) },
                      { label: 'Cards', value: prefs.customSurface, onChange: (customSurface) => change({ customSurface }) },
                      { label: 'Text', value: prefs.customText, onChange: (customText) => change({ customText }) },
                    ]}
                  />
                )}
                {prefs.theme === 'custom' && <p className="muted spaced">Colors that would make text hard to read are moved to the nearest readable shade.</p>}
              </Card>
              <Card title="Theme presets">
                <Tiles
                  label="Complete looks. Your text settings stay as they are."
                  tiles={mapValues(P.PRESETS, (name, preset) => ({ label: name, colors: swatchOf(P.applyPreset(prefs, preset), systemIsLight) }))}
                  value={Object.keys(P.PRESETS).find((name) => P.samePreferences(P.applyPreset(prefs, P.PRESETS[name] ?? {}), prefs)) ?? null}
                  onChange={(name) => change(P.applyPreset(prefs, P.PRESETS[name] ?? {}))}
                />
              </Card>
              <Card title="Your saved themes">
                {themes.length ? (
                  <ul className="records">
                    {themes.map((theme) => (
                      <li key={theme.name}>
                        <div>
                          <strong>{theme.name}</strong>
                          <span>{`${P.THEMES[theme.look.theme]}, ${P.ACCENTS[theme.look.accent].toLowerCase()} accent`}</span>
                        </div>
                        <button className="button" type="button" aria-label={`Preview ${theme.name}`} onClick={() => change({ ...theme.look, image: prefs.image })}>
                          Preview
                        </button>
                        <ConfirmButton
                          className="small-button"
                          label="Delete"
                          ariaLabel={`Delete ${theme.name}`}
                          title="Delete theme"
                          message={`${theme.name} will be deleted. The look you use now does not change.`}
                          onConfirm={() => saveThemes(themes.filter((other) => other !== theme))}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">Save a look under a name to use it again later.</p>
                )}
              </Card>
            </>
          )}
          {section === 'typography' && <Typography prefs={prefs} change={change} />}
          {section === 'colors' && <AccentColors prefs={prefs} change={change} systemIsLight={systemIsLight} />}
          {section === 'background' && (
            <Backgrounds prefs={prefs} change={change} systemIsLight={systemIsLight} signedIn={signedIn} hasImage={shown !== undefined || prefs.image !== null} onPicture={(picture) => setDraft({ prefs: { ...prefs, background: 'image', effects: true }, picture })} onRemove={() => setDraft({ prefs: { ...prefs, image: null, background: prefs.background === 'image' ? 'plain' : prefs.background } })} />
          )}
          {section === 'animations' && <Animations prefs={prefs} change={change} />}
          {section === 'layout' && (
            <Card title="Layout">
              <Choice label="Interface density" options={P.DENSITIES} value={prefs.density} onChange={(density) => change({ density })} />
              <Choice label="Page width" options={P.PAGE_WIDTHS} value={prefs.pageWidth} onChange={(pageWidth) => change({ pageWidth })} />
              <Choice label="Sidebar appearance" options={P.SIDEBARS} value={prefs.sidebar} onChange={(sidebar) => change({ sidebar })} />
            </Card>
          )}
          {section === 'components' && <Components prefs={prefs} change={change} />}
        </div>
        <div className="studio-side">
          <Preview prefs={prefs} systemIsLight={systemIsLight} image={shown} />
          <div className="studio-actions actions">
            <button className="button primary" type="button" disabled={!dirty || busy} onClick={() => act(() => apply(draft ?? { prefs }), `Applied. ${saved}`)}>
              Apply changes
            </button>
            {dirty && (
              <button className="button" type="button" disabled={busy} onClick={() => setDraft(null)}>
                Discard
              </button>
            )}
            <Failure>{failure}</Failure>
            {notice && <p role="status">{notice}</p>}
          </div>
          <div className="actions">
            <ModalButton label="Save custom theme" title="Save custom theme">
              {(close) => (
                <Form
                  submitLabel="Save theme"
                  validate={({ name = '' }) => ({ name: !name.trim() ? 'Enter a name.' : themes.length >= P.MAX_THEMES && !themes.some((theme) => theme.name === name.trim()) ? `You can keep up to ${P.MAX_THEMES} themes. Delete one first.` : undefined })}
                  onSubmit={({ name = '' }) =>
                    attempt(async () => {
                      const theme = { name: name.trim(), look: { ...prefs, image: null } }
                      await saveThemes([...themes.filter((other) => other.name !== theme.name), theme])
                      close()
                      setNotice(`${theme.name} is in your saved themes.`)
                    })
                  }
                >
                  {(errors) => <Field label="Name" name="name" maxLength={40} error={errors.name} hint="An existing theme with this name is replaced." />}
                </Form>
              )}
            </ModalButton>
            <ConfirmButton label="Reset to default" title="Reset to default" message="Fonts, colors, background and motion go back to the original LIFEORA look. Your saved themes are kept, and an uploaded background is deleted." onConfirm={() => act(() => apply({ prefs: P.DEFAULTS }), `The default look is back. ${saved}`)} />
          </div>
          {dirty && <p className="muted">These changes are only in the preview so far.</p>}
          {!signedIn && <p className="muted">Sign in to use your look on all your devices.</p>}
        </div>
      </div>
    </>
  )
}

function Typography({ prefs, change }: SectionProps) {
  const [installed] = useState(() => isInstalled('Bahnschrift'))
  const usesBahnschrift = prefs.bodyFont === 'bahnschrift' || prefs.headingFont === 'bahnschrift'
  return (
    <>
      <Card title="Font">
        <Tiles
          label="Font family"
          tiles={mapValues(P.FONTS, (font, { label }) => ({ label, sample: 'Aa 123', style: { fontFamily: fontStack(font) } }))}
          value={prefs.bodyFont}
          onChange={(bodyFont) => change({ bodyFont })}
        />
        {usesBahnschrift && (
          <>
            <p className="notice">
              {installed
                ? 'Bahnschrift is installed on this device. Devices without it, such as most phones, show Sofia Sans, a similar open font.'
                : 'Bahnschrift comes with Windows and is not installed on this device, so you see Sofia Sans, a similar open font. Your Windows devices show Bahnschrift.'}
            </p>
            <Choice label="Bahnschrift width" options={P.FONT_WIDTHS} value={prefs.fontWidth} onChange={(fontWidth) => change({ fontWidth })} />
          </>
        )}
      </Card>
      <Card title="Headings">
        <div className="field">
          <label htmlFor="heading-font">Heading font</label>
          <select id="heading-font" value={prefs.headingFont} onChange={(event) => change({ headingFont: event.target.value as Prefs['headingFont'] })}>
            <option value="same">Same as the text</option>
            {Object.entries(P.FONTS).map(([font, { label }]) => (
              <option key={font} value={font}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Choice label="Heading weight" options={P.HEADING_WEIGHTS} value={prefs.headingWeight} onChange={(headingWeight) => change({ headingWeight })} />
        <Choice label="Heading size" options={P.HEADING_SIZES} value={prefs.headingSize} onChange={(headingSize) => change({ headingSize })} />
      </Card>
      <Card title="Body text">
        <Choice label="Font size" options={P.TEXT_SIZES} value={prefs.textSize} onChange={(textSize) => change({ textSize })} />
        <Choice label="Font weight" options={P.TEXT_WEIGHTS} value={prefs.textWeight} onChange={(textWeight) => change({ textWeight })} />
        <Choice label="Line spacing" options={P.LINE_SPACINGS} value={prefs.lineSpacing} onChange={(lineSpacing) => change({ lineSpacing })} />
        <Choice label="Letter spacing" options={P.LETTER_SPACINGS} value={prefs.letterSpacing} onChange={(letterSpacing) => change({ letterSpacing })} />
      </Card>
    </>
  )
}

function AccentColors({ prefs, change, systemIsLight }: SectionProps & { systemIsLight: boolean }) {
  const accentOf = (accent: Prefs['accent']) => lookOf({ ...prefs, accent }, systemIsLight).vars['--accent'] ?? ''
  return (
    <Card title="Accent color">
      <Tiles label="Used for buttons, charts, the sidebar and highlights" tiles={mapValues(P.ACCENTS, (accent, label) => ({ label, colors: [accentOf(accent)] }))} value={prefs.accent} onChange={(accent) => change({ accent })} />
      {prefs.accent === 'custom' && <Colors label="Your accent" colors={[{ label: 'Accent color', value: prefs.customAccent, onChange: (customAccent) => change({ customAccent }) }]} />}
      {prefs.accent === 'custom' && accentOf('custom') !== prefs.customAccent && <p className="notice">This color is hard to read on your theme, so a slightly lighter or darker shade is used.</p>}
    </Card>
  )
}

function Backgrounds({ prefs, change, systemIsLight, signedIn, hasImage, onPicture, onRemove }: SectionProps & { systemIsLight: boolean; signedIn: boolean; hasImage: boolean; onPicture: (picture: { blob: Blob; url: string }) => void; onRemove: () => void }) {
  const { busy, failure, run } = useAction()
  const { vars } = lookOf(prefs, systemIsLight, true)
  const page = vars['--bg'] ?? '#000000'
  const layers = prefs.gradient ?? ([vars['--layer-1'], vars['--layer-2'], vars['--layer-3']] as [string, string, string])
  // The picture can be chosen as a style once there is one.
  const styles = Object.fromEntries(Object.entries(P.BACKGROUNDS).filter(([style]) => style !== 'image' || hasImage)) as typeof P.BACKGROUNDS
  return (
    <>
      <Card title="Background">
        <Switches label="Background effects" switches={[{ label: 'Show background effects', on: prefs.effects, onChange: (effects) => change({ effects }) }]} />
        <Tiles label="Style" tiles={mapValues(styles, (_, label) => ({ label }))} value={prefs.background} onChange={(background) => change({ background, effects: background === 'plain' ? prefs.effects : true })} />
        <Slider label="Intensity" value={prefs.intensity} max={P.LIMITS.intensity} unit="%" onChange={(intensity) => change({ intensity })} />
        <Slider label="Animation speed" value={prefs.speed} max={P.LIMITS.speed} unit="%" onChange={(speed) => change({ speed })} />
        <p className="muted">0% keeps the background still. Intensity stops where text would become hard to read.</p>
      </Card>
      <Card title="Background colors">
        <Colors label="Page color" colors={[{ label: 'Page', value: page, onChange: (pageColor) => change({ pageColor }) }]} />
        <Colors
          label="Effect colors"
          colors={layers.map((color, index) => ({
            label: `Color ${index + 1}`,
            value: color,
            onChange: (value) => change({ gradient: layers.map((old, at) => (at === index ? value : old)) as [string, string, string] }),
          }))}
        />
        {(prefs.pageColor || prefs.gradient) && (
          <button className="button" type="button" onClick={() => change({ pageColor: null, gradient: null })}>
            Follow the theme again
          </button>
        )}
      </Card>
      <Card title="Your own image">
        {signedIn ? (
          <>
            <p className="muted">Only you can see it. A smaller copy is stored, without details such as where the photo was taken.</p>
            <div className="actions spaced">
              <label className="button file">
                {busy ? 'Preparing' : hasImage ? 'Choose another image' : 'Choose an image'}
                <input
                  className="sr-only"
                  type="file"
                  accept="image/*"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file)
                      void run(async () => {
                        const blob = await preparePhoto(file, 1920)
                        onPicture({ blob, url: await asDataUrl(blob) })
                      })
                  }}
                />
              </label>
              {hasImage && (
                <button className="button" type="button" onClick={onRemove}>
                  Remove image
                </button>
              )}
            </div>
            <Failure>{failure}</Failure>
          </>
        ) : (
          <p className="muted">Sign in to use your own image. It is stored privately in your account.</p>
        )}
      </Card>
    </>
  )
}

function Animations({ prefs, change }: SectionProps) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const off = prefs.motion === 'none'
  return (
    <Card title="Animations">
      {reduced && <p className="notice">Your device asks for reduced motion, so LIFEORA shows no animations whatever you choose here.</p>}
      <Choice label="Amount of motion" options={P.MOTIONS} value={prefs.motion} onChange={(motion) => change({ motion })} />
      <Switches
        label="Which parts move"
        switches={(Object.entries(P.MOTION_PARTS) as [P.MotionPart, string][]).map(([part, label]) => ({
          label,
          on: !off && !prefs.motionOff.includes(part),
          disabled: off,
          onChange: (on) => change({ motionOff: on ? prefs.motionOff.filter((other) => other !== part) : [...prefs.motionOff, part] }),
        }))}
      />
      <p className="muted">No animation also keeps moving backgrounds still.</p>
    </Card>
  )
}

function Components({ prefs, change }: SectionProps) {
  const current = Object.keys(P.STYLES).find((name) => Object.entries(P.STYLES[name] ?? {}).every(([key, value]) => prefs[key as keyof Prefs] === value)) ?? null
  return (
    <>
      <Card title="Style presets">
        <Tiles label="Shapes, borders, shadows and glass together" tiles={mapValues(P.STYLES, (name) => ({ label: name }))} value={current} onChange={(name) => change(P.STYLES[name] ?? {})} />
      </Card>
      <Card title="Details">
        <Slider label="Card corner radius" value={prefs.radius} max={P.LIMITS.radius} unit=" px" onChange={(radius) => change({ radius })} />
        <Choice label="Button shape" options={P.BUTTON_SHAPES} value={prefs.buttons} onChange={(buttons) => change({ buttons })} />
        <Choice label="Shadows" options={P.SHADOWS} value={prefs.shadow} onChange={(shadow) => change({ shadow })} />
        <Choice label="Card borders" options={P.BORDERS} value={prefs.border} onChange={(border) => change({ border })} />
        <Slider label="Card transparency" value={prefs.transparency} max={P.LIMITS.transparency} unit="%" onChange={(transparency) => change({ transparency })} />
        <Slider label="Glass blur" value={prefs.blur} max={P.LIMITS.blur} unit=" px" onChange={(blur) => change({ blur })} />
        <p className="muted">Transparency and blur show with a background effect or your own image.</p>
      </Card>
    </>
  )
}
