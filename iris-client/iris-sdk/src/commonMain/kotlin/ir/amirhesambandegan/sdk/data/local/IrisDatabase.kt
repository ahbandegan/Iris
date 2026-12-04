package ir.amirhesambandegan.sdk.data.local

import androidx.room.ConstructedBy
import androidx.room.Database
import androidx.room.RoomDatabase
import androidx.room.RoomDatabaseConstructor

@Database(entities = [NotificationEntity::class], version = 1)
@ConstructedBy(IrisDatabaseConstructor::class)
abstract class IrisDatabase : RoomDatabase() {
    abstract fun notificationDao(): NotificationDao
}

@Suppress("KotlinNoActualForExpect")
expect object IrisDatabaseConstructor : RoomDatabaseConstructor<IrisDatabase> {
    override fun initialize(): IrisDatabase
}