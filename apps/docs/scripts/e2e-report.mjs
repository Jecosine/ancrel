// Both --list and completed JSON reports group projects under each spec.
// Use the file once and omit coordinates from the key so edits above a test
// don't invalidate the timing sample.
export function reportTests(report) {
  const tests = []
  function visit(suite, parents) {
    for (const spec of suite.specs) {
      const title = [...parents, spec.title].join(' › ')
      const { file, line, column } = spec
      for (const { projectName: project, results } of spec.tests) {
        const id = [project, file, title].join(' › ')
        const duration = results.reduce((ms, result) => ms + result.duration, 0)
        tests.push({ id, project, file, line, column, title, duration })
      }
    }
    for (const child of suite.suites ?? []) visit(child, [...parents, child.title])
  }
  for (const suite of report.suites) visit(suite, [])
  return tests
}
