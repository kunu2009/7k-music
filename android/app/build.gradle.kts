plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.music7k.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.music7k.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 3
        versionName = "2.1.0"

        // Point this to your deployed 7K Music production HTTPS URL
        buildConfigField(
            "String",
            "APP_URL",
            "\"https://ais-pre-xxveik6tikhnxfbhzqvxx7-105558126437.asia-southeast1.run.app\""
        )
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("SIGNING_STORE_FILE")
            if (!keystorePath.isNullOrBlank() && file(keystorePath).exists()) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("SIGNING_STORE_PASSWORD") ?: "7kmusic2026"
                keyAlias = System.getenv("SIGNING_KEY_ALIAS") ?: "7kmusic"
                keyPassword = System.getenv("SIGNING_KEY_PASSWORD") ?: "7kmusic2026"
            } else {
                // Fall back to debug keystore so local/CI release builds remain directly installable
                initWith(getByName("debug"))
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.media:media:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
