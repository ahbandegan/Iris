package ir.amirhesambandegan.sdk.model

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.json.Json

class IrisModelsTest {
    private val json = Json { ignoreUnknownKeys = true }

    @OptIn(ExperimentalTime::class)
    @Test
    fun decodesNestJsPushPayloadWithIsoTimestampAndMixedPayloadTypes() {
        val raw = """
            {
              "messageId": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
              "notificationId": "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
              "title": "Order Confirmed",
              "body": "Package #4921 is on its way",
              "priority": "HIGH",
              "payload": {
                "orderId": "4921",
                "attempt": 2,
                "urgent": true
              },
              "timestamp": "2026-12-04T15:00:00.000Z"
            }
        """.trimIndent()

        val notification = json.decodeFromString<IrisNotification>(raw)

        assertEquals("cccccccc-cccc-4ccc-8ccc-cccccccccccc", notification.messageId)
        assertEquals("HIGH", notification.priority)
        assertEquals("4921", notification.payloadString("orderId"))
        assertEquals("2", notification.payloadString("attempt"))
        assertNotNull(notification.payload)
        assertEquals(Instant.parse("2026-12-04T15:00:00.000Z").toEpochMilliseconds(), notification.timestamp)
    }

    @Test
    fun decodesNumericTimestampAndNullPayload() {
        val raw = """
            {
              "messageId": "msg-1",
              "notificationId": "notif-1",
              "title": "Ping",
              "body": "Body",
              "payload": null,
              "timestamp": 1733324400000
            }
        """.trimIndent()

        val notification = json.decodeFromString<IrisNotification>(raw)

        assertEquals("NORMAL", notification.priority)
        assertNull(notification.payload)
        assertEquals(1733324400000L, notification.timestamp)
    }
}
