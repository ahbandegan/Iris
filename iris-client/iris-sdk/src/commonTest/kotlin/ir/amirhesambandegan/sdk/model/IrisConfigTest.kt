package ir.amirhesambandegan.sdk.model

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class IrisConfigTest {
    @Test
    fun buildsExpectedRestAndSocketUrls() {
        val config = IrisConfig(
            baseUrl = "https://push.example.com/",
            socketNamespace = "iris"
        )

        assertEquals("https://push.example.com", config.cleanBaseUrl)
        assertEquals("https://push.example.com/api/v1", config.restApiUrl)
        assertEquals("https://push.example.com/iris", config.socketUrl)
    }

    @Test
    fun blankBaseUrlFailsValidation() {
        assertFailsWith<IllegalArgumentException> {
            IrisConfig(baseUrl = "   ")
        }
    }

    @Test
    fun invalidReconnectBoundsFailValidation() {
        assertFailsWith<IllegalArgumentException> {
            IrisConfig(
                baseUrl = "http://localhost:3000",
                reconnectDelayMs = 5_000L,
                maxReconnectDelayMs = 1_000L
            )
        }
    }
}
