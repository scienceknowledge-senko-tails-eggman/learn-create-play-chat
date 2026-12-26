import java.util.Properties

plugins {
    id("com.android.application")
}

val versionProps = Properties().apply {
    val file = rootProject.file("version.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

val appVersionName = versionProps.getProperty("versionName", "1.0.0")
val appVersionCode = versionProps.getProperty("versionCode", "1").toInt()

val keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
val keystorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
val keyAliasEnv = System.getenv("ANDROID_KEY_ALIAS")
val keyPasswordEnv = System.getenv("ANDROID_KEY_PASSWORD")
val hasReleaseKeystore = !keystorePath.isNullOrBlank() &&
    !keystorePassword.isNullOrBlank() &&
    !keyAliasEnv.isNullOrBlank() &&
    !keyPasswordEnv.isNullOrBlank()

// Keep phone resources and permissions out of the standalone watch package.
val watchBuild = providers.gradleProperty("wear").orNull == "true"
if (watchBuild) {
    layout.buildDirectory.set(layout.projectDirectory.dir("build/watch"))
    val watchAssets = tasks.register<Sync>("prepareWatchAssets") {
        from("../../ios/PipCompanion") { include("watch-pip-*.png") }
        from("../../../site/explore") { include("lessons.json") }
        into(layout.buildDirectory.dir("generated/watchAssets"))
    }
    tasks.named("preBuild").configure { dependsOn(watchAssets) }
}
// Every app shows its own words in the language of the device.
val translationAssets = tasks.register<Sync>("prepareTranslationAssets") {
    from("../..") { include("translations.json") }
    // Lessons and answers from the site use the website's own translations.
    if (watchBuild) from("../../../prototype/i18n") { include("*.json") }
    into(layout.buildDirectory.dir("generated/translationAssets"))
}
tasks.named("preBuild").configure { dependsOn(translationAssets) }

android {
    if (watchBuild) {
        sourceSets.getByName("main").apply {
            setRoot("src/watch")
            assets.srcDir("build/watch/generated/watchAssets")
        }
    }
    sourceSets.getByName("main").apply {
        kotlin.srcDir("src/shared/java")
        assets.srcDir(layout.buildDirectory.dir("generated/translationAssets").get().asFile)
    }
    namespace = "app.learncreateplaychat.app"
    // The Android version used to build the app. Newer building blocks need it.
    // It does not change which phones can install the app (minSdk) or how the app behaves (targetSdk).
    compileSdk = 37

    defaultConfig {
        applicationId = if (watchBuild) "app.learncreateplaychat.wear" else "app.learncreateplaychat.app"
        minSdk = if (watchBuild) 28 else 24
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName
        buildConfigField("String", "SITE_URL", "\"https://life-in-play.vercel.app\"")
        buildConfigField("String", "RELEASES_API_URL", "\"https://life-in-play.vercel.app/downloads/latest\"")
    }

    signingConfigs {
        if (hasReleaseKeystore) {
            create("release") {
                storeFile = file(keystorePath!!)
                storePassword = keystorePassword
                keyAlias = keyAliasEnv
                keyPassword = keyPasswordEnv
                enableV1Signing = true
                enableV2Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = if (hasReleaseKeystore) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    splits {
        abi {
            isEnable = !watchBuild
            reset()
            include("arm64-v8a", "x86_64")
            isUniversalApk = false
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    if (watchBuild) return@dependencies
    implementation("androidx.core:core-ktx:1.20.0")
    implementation("androidx.appcompat:appcompat:1.8.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.2.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
}
