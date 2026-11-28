const { withSettingsGradle } = require("expo/config-plugins");

const MARKER = "// deckbridge-windows-short-builddir";
const SNIPPET = `
${MARKER}
if (System.getProperty('os.name').toLowerCase().contains('windows')) {
  def shortCxxRoot = new File(System.getProperty('user.home'), '.dbx')
  shortCxxRoot.mkdirs()
  def cmakeHook = new File(shortCxxRoot, 'obj-max.cmake')
  cmakeHook.text = 'set(CMAKE_OBJECT_PATH_MAX 240 CACHE STRING "" FORCE)\\nset(CMAKE_OBJECT_PATH_MAX 240)\\n'
  def cmakeHookPath = cmakeHook.absolutePath.replace('\\\\', '/')
  gradle.beforeProject { proj ->
    if (proj.path != ':') {
      def slug = Integer.toHexString(proj.path.hashCode())
      proj.pluginManager.withPlugin('com.android.library') {
        proj.android.externalNativeBuild.cmake.buildStagingDirectory = new File(shortCxxRoot, slug)
        proj.android.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_PROJECT_INCLUDE_BEFORE=\${cmakeHookPath}")
      }
      proj.pluginManager.withPlugin('com.android.application') {
        proj.android.externalNativeBuild.cmake.buildStagingDirectory = new File(shortCxxRoot, slug)
        proj.android.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_PROJECT_INCLUDE_BEFORE=\${cmakeHookPath}")
      }
    }
  }
}
`;

/**
 * Prevents Windows MAX_PATH failures in CMake/Ninja/Prefab by routing CMake staging
 * under `~/.dbx/<hash>` and capping `CMAKE_OBJECT_PATH_MAX` to 240.
 */
module.exports = function withWindowsShortBuildDir(config) {
  return withSettingsGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents = `${cfg.modResults.contents.trimEnd()}\n${SNIPPET}`;
    }
    return cfg;
  });
};
