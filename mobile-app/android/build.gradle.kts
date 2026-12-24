allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

// Force every Android project (app + plugin subprojects) to compile against the
// same SDK version. Some plugins (e.g. geocoding_android) hard-code an older
// compileSdk than the AndroidX dependencies they pull in require, which makes
// the AAR metadata check fail. gradle.afterProject is used so the hook is also
// applied to plugin subprojects that are added/evaluated later.
gradle.afterProject {
    val android = extensions.findByName("android") ?: return@afterProject
    for (m in android.javaClass.methods) {
        if (m.parameterTypes.size != 1) continue
        val pt = m.parameterTypes[0]
        val isInt = pt == Int::class.javaPrimitiveType || pt == Integer::class.java
        if (!isInt) continue
        if (m.name == "compileSdkVersion" || m.name == "setCompileSdk") {
            try {
                m.invoke(android, 36)
            } catch (_: Exception) {
            }
            break
        }
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    project.evaluationDependsOn(":app")
    tasks.configureEach {
        if (name.contains("lintVital", ignoreCase = true)) {
            enabled = false
        }
    }
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
