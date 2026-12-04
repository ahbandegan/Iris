package ir.amirhesambandegan.sdk.network

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.plugins.ClientRequestException
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import ir.amirhesambandegan.sdk.model.RegisterDeviceRequest
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse

class IrisRestApiTest {
    @Test
    fun registerAndSubscribeUseExpectedRoutesAndOmitNullFields() = runTest {
        val recordedRequests = mutableListOf<Pair<String, String>>()

        val engine = MockEngine { request ->
            val bodyText = (request.body as? TextContent)?.text.orEmpty()
            recordedRequests += request.url.encodedPath to bodyText

            when (request.url.encodedPath) {
                "/api/v1/devices/register" -> respond(
                    content = """
                        {
                          "device": { "id": "dev-1", "deviceUuid": "uuid-1", "userId": null },
                          "accessToken": "jwt-token-123"
                        }
                    """.trimIndent(),
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                )
                "/api/v1/topics/subscribe", "/api/v1/topics/unsubscribe" -> {
                    assertEquals("Bearer jwt-token-123", request.headers[HttpHeaders.Authorization])
                    respond(
                        content = """{"deviceId":"dev-1","subscribed":["news"]}""",
                        status = HttpStatusCode.OK,
                        headers = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                    )
                }
                else -> respond("Not found", HttpStatusCode.NotFound)
            }
        }

        val api = IrisRestApi(engine)
        val reg = api.registerDevice(
            restApiUrl = "http://localhost:3000/api/v1",
            request = RegisterDeviceRequest(
                deviceUuid = "uuid-1",
                userId = null,
                platform = "DESKTOP",
                appVersion = "1.0.0",
                deviceModel = "Linux"
            )
        )
        assertEquals("jwt-token-123", reg.accessToken)
        assertFalse(recordedRequests[0].second.contains("\"userId\":null"))

        api.subscribeTopics("http://localhost:3000/api/v1", reg.accessToken, listOf("news"))
        assertEquals("/api/v1/topics/subscribe", recordedRequests[1].first)

        api.unsubscribeTopics("http://localhost:3000/api/v1", reg.accessToken, listOf("news"))
        assertEquals("/api/v1/topics/unsubscribe", recordedRequests[2].first)
        api.close()
    }

    @Test
    fun non2xxThrowsExceptionInsteadOfSilentSuccess() = runTest {
        val engine = MockEngine {
            respond("Unauthorized", HttpStatusCode.Unauthorized)
        }
        val api = IrisRestApi(engine)

        assertFailsWith<ClientRequestException> {
            api.subscribeTopics("http://localhost:3000/api/v1", "bad-token", listOf("news"))
        }
        api.close()
    }
}
