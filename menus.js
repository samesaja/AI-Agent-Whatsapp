import { MongoClient } from 'mongodb';
import axios from 'axios';

async function tanyai(prompt) {
    //const URI_H2OGPT = 'http://192.168.60.87:6000/api/v1/tanya';
    const URI_H2OGPT = 'http://10.10.71.24:3500/api/v1/tanya';
    //const pertanyaan = template.replace('{tanya}', prompt)
    //console.log(pertanyaan)
    try {
        const response = await axios.post(URI_H2OGPT, {
            tanya: prompt,
            mode: 'document',
            id: 'xx',
            file: ''
        });
        const thedata = response.data.hsil;
        return thedata;
    } catch (error) {
        throw error;
    }
}

export { tanyai }
