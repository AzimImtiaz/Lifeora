/** True when a font is installed on this device: text set in it is then as wide in front of two very different fallbacks. */
export function isInstalled(font: string): boolean {
  const probe = document.createElement('span')
  probe.textContent = 'mmmmmmmmmmlliWW0123'
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-size:72px'
  document.body.append(probe)
  const widthOf = (family: string) => {
    probe.style.fontFamily = family
    return probe.getBoundingClientRect().width
  }
  const [mono, serif, first, second] = [widthOf('monospace'), widthOf('serif'), widthOf(`'${font}', monospace`), widthOf(`'${font}', serif`)]
  probe.remove()
  return first === second && mono !== serif
}
