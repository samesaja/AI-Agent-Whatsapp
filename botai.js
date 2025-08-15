import { ObjectId } from 'bson';
import { MongoClient } from 'mongodb';

async function handleIncomingMessage(pesan) {
    if (pesan === "buatkan saya meeting hari ini") {
        return "ok";
    } else {
        throw new Error("Chat tidak dikenali");
    }
}

export { handleIncomingMessage };
