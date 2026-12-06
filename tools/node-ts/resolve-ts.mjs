const typed = ['.ts', '.js', '.mjs', '.json', '.cjs'];

function hasExtension(specifier) {
  return typed.some((extension) => specifier.endsWith(extension));
}

export async function resolve(specifier, context, nextResolve) {
  const relative = specifier.startsWith('./') || specifier.startsWith('../');
  if (relative && !hasExtension(specifier)) {
    return nextResolve(`${specifier}.ts`, context);
  }
  return nextResolve(specifier, context);
}
